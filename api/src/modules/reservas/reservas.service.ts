import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { diaDaSemanaIso, diaEmSaoPaulo, limitesDoDia, relogioEmSaoPaulo } from "../../lib/fuso";
import { inicioDaAula } from "../turmas/regras";
import { SQLSTATE, violouConstraint } from "../../lib/erroBanco";
import type { Prisma, Reserva, StatusReserva } from "../../generated/prisma/client";
import type { UsuarioToken } from "../../lib/jwt";
import { gateway } from "../pagamentos/gateway";
import type { CriarReservaDTO } from "./reservas.schemas";
import { calcularReembolso, type Reembolso } from "./reembolso";
import { limiteParaRealizar, situacaoNoShow } from "./finalizacao";

// Service das reservas: regras de negócio + Prisma, sem Express.

const UMA_HORA_EM_MS = 60 * 60 * 1000; // RN02: duração padrão de 1 hora
const PRAZO_PAGAMENTO_EM_MS = 30 * 60 * 1000; // premissa: PENDENTE expira em 30 min sem pagamento
const VALOR_RESERVA = "100.00"; // valor fictício; o preço não varia por horário (premissa)

// Precisa bater com o WHERE da constraint "reservas_sem_sobreposicao" na migration.
const STATUS_QUE_LIBERAM_HORARIO: StatusReserva[] = ["CANCELADA", "EXPIRADA"];

// valor é Decimal no banco. Na resposta vai como texto com 2 casas ("100.00"):
// dinheiro em número (float) pode perder precisão (0.1 + 0.2 !== 0.3).
export function paraResposta<T extends Pick<Reserva, "valor">>(reserva: T) {
  return { ...reserva, valor: reserva.valor.toFixed(2) };
}

// ---------------------------------------------------------------------------
// Expiração
// ---------------------------------------------------------------------------

// Prazo para pagar: 30 min após a criação, mas nunca depois do início do jogo
// (uma reserva feita às 18:50 para as 19:00 vence às 19:00, não às 19:20).
export function calcularExpiracao(criadaEm: Date, inicio: Date) {
  return new Date(Math.min(criadaEm.getTime() + PRAZO_PAGAMENTO_EM_MS, inicio.getTime()));
}

// A regra de "vencida" vale na hora, sem depender do job ter rodado.
export function estaVencida(reserva: Pick<Reserva, "status" | "expiraEm">, agora = new Date()) {
  return reserva.status === "PENDENTE" && reserva.expiraEm.getTime() <= agora.getTime();
}

// Status que a reserva tem AGORA, mesmo que o job ainda não o tenha gravado (na hospedagem
// gratuita a API dorme e os jobs param). Função pura, usada nas leituras: um GET não escreve.
export function statusEfetivo(reserva: Pick<Reserva, "status" | "expiraEm" | "fim">, agora: Date): StatusReserva {
  if (estaVencida(reserva, agora)) return "EXPIRADA";
  if (reserva.status === "CONFIRMADA" && situacaoNoShow(reserva.fim, agora) === "PRAZO_ENCERRADO") return "REALIZADA";
  return reserva.status;
}

// Marca como EXPIRADA toda PENDENTE cujo prazo passou. É um único UPDATE condicional:
// idempotente (rodar duas vezes não estraga nada) e seguro contra o pagamento,
// porque, se a linha estiver travada por um pagamento em andamento, o Postgres espera
// o commit e reavalia o WHERE (a reserva já CONFIRMADA não é mais PENDENTE).
// Usado pelo job periódico e antes de criar uma reserva (filtro por quadra).
export async function expirarReservasVencidas(agora = new Date(), filtro: { quadraId?: number } = {}) {
  const { count } = await prisma.reserva.updateMany({
    where: { ...filtro, status: "PENDENTE", expiraEm: { lte: agora } },
    data: { status: "EXPIRADA" },
  });
  return count;
}

// ---------------------------------------------------------------------------
// Finalização (REALIZADA)
// ---------------------------------------------------------------------------

// Marca como REALIZADA toda CONFIRMADA cujo fim passou há 24h ou mais (sem no-show
// marcado nesse prazo). Mesmo padrão da expiração: um único UPDATE condicional,
// idempotente. Se o ADMIN estiver marcando no-show na mesma reserva (linha travada),
// o Postgres espera o commit e reavalia o WHERE: a reserva já NO_SHOW não é mais
// CONFIRMADA e fica como está. Usado pelo job periódico.
export async function realizarReservasEncerradas(agora = new Date()) {
  const { count } = await prisma.reserva.updateMany({
    where: { status: "CONFIRMADA", fim: { lte: limiteParaRealizar(agora) } },
    data: { status: "REALIZADA" },
  });
  return count;
}

// ---------------------------------------------------------------------------
// Trava da linha (concorrência)
// ---------------------------------------------------------------------------

// SELECT ... FOR UPDATE: trava a linha da reserva até o fim da transação.
// Outra transação que tente travar ou alterar a mesma reserva (pagar, cancelar,
// o job de expiração) espera a primeira terminar e então lê o estado já atualizado.
// O Prisma não tem FOR UPDATE na API normal, por isso o $queryRaw (com template
// string: o id vira parâmetro, sem risco de SQL injection).
export async function travarReserva(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT id FROM reservas WHERE id = ${id} FOR UPDATE`;
  // Lida depois da trava, dentro da mesma transação: vem o estado mais recente.
  return tx.reserva.findUnique({ where: { id } });
}

// Resultado de uma transação que precisa GRAVAR algo e mesmo assim responder com erro
// (ex.: marcar EXPIRADA e devolver 409). Lançar o erro dentro da transação desfaria
// a gravação (rollback); por isso a transação devolve o erro e quem chamou o lança
// depois do commit.
export type ResultadoTransacao<T> = { ok: true; valor: T } | { ok: false; erro: AppError };

export function erroDeReservaExpirada() {
  return new AppError(409, "RESERVA_EXPIRADA", "O prazo para pagar esta reserva acabou. Faça uma nova reserva.");
}

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

// A quadra está livre para uma reserva de 1h começando em hora cheia ("inicio")?
// Usada pela interpretação com IA para PROPOR um horário; não reserva nada.
// Confere as mesmas regras que o banco garante no INSERT:
// - outra reserva que ocupa o horário (constraint "reservas_sem_sobreposicao"; PENDENTE
//   vencida não conta, como na agenda do dia);
// - aula de turma ativa nesse dia da semana e hora (gatilho "reservas_bloqueio_turma", RN09).
// É só uma consulta: entre a proposta e o POST /reservas alguém pode pegar o horário,
// e aí o POST responde 409 como sempre.
export async function quadraLivreNoHorario(quadraId: number, inicio: Date, fim: Date, agora = new Date()) {
  const reserva = await prisma.reserva.findFirst({
    where: {
      quadraId,
      status: { notIn: STATUS_QUE_LIBERAM_HORARIO },
      NOT: { status: "PENDENTE", expiraEm: { lte: agora } },
      inicio: { lt: fim },
      fim: { gt: inicio },
    },
    select: { id: true },
  });
  if (reserva) return false;

  const dia = diaEmSaoPaulo(inicio);
  const turmas = await prisma.turma.findMany({
    where: { quadraId, ativa: true, diaSemana: diaDaSemanaIso(dia), hora: relogioEmSaoPaulo(inicio).hora },
    select: { diaSemana: true, hora: true, vigenteDesde: true },
  });
  // inicioDaAula devolve null se a turma ainda não existia nesse dia (vigenteDesde).
  return !turmas.some((turma) => inicioDaAula(turma, dia) !== null);
}

export async function criar(clienteId: number, { quadraId, inicio, origem }: CriarReservaDTO) {
  const quadra = await prisma.quadra.findUnique({ where: { id: quadraId } });
  if (!quadra) {
    throw new AppError(404, "QUADRA_NAO_ENCONTRADA", `Quadra ${quadraId} não encontrada`);
  }
  if (!quadra.ativa) {
    throw new AppError(422, "QUADRA_INATIVA", `A quadra ${quadra.nome} não está disponível para reservas`);
  }
  const agora = new Date();
  if (inicio.getTime() <= agora.getTime()) {
    throw new AppError(422, "HORARIO_NO_PASSADO", "Não é possível reservar um horário que já passou");
  }
  // RN03: a arena funciona todos os dias, inclusive feriados -> sem checagem de dia/horário.

  // Uma PENDENTE vencida que o job ainda não marcou continuaria bloqueando o horário
  // na exclusion constraint. Expira as desta quadra antes de tentar inserir.
  await expirarReservasVencidas(agora, { quadraId });

  // Sem checar conflito antes: quem garante "sem sobreposição" é a exclusion
  // constraint do banco. Uma checagem aqui teria a mesma corrida (duas requisições
  // veem o horário livre ao mesmo tempo) e duplicaria a regra.
  try {
    const reserva = await prisma.reserva.create({
      data: {
        quadraId,
        clienteId,
        inicio,
        fim: new Date(inicio.getTime() + UMA_HORA_EM_MS),
        valor: VALOR_RESERVA,
        expiraEm: calcularExpiracao(agora, inicio),
        // Só informativo (estatística): MANUAL por padrão, IA quando o app usou a proposta
        // da IA. Não muda nenhuma regra: valor, prazo e validações são os mesmos.
        origem,
        // status (PENDENTE, RN05) usa o default do schema
      },
    });
    return paraResposta(reserva);
  } catch (erro) {
    if (violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "reservas_sem_sobreposicao")) {
      throw new AppError(409, "HORARIO_INDISPONIVEL", "Esta quadra já está reservada nesse horário");
    }
    // Gatilho "reservas_bloqueio_turma" (migration *_turmas): a aula de uma turma ocupa a quadra.
    if (violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "reservas_conflito_com_turma")) {
      throw new AppError(409, "HORARIO_INDISPONIVEL", "Esta quadra tem aula de uma turma nesse horário");
    }
    throw erro; // qualquer outro erro segue para o errorHandler (500)
  }
}

export async function listarDoCliente(clienteId: number) {
  const reservas = await prisma.reserva.findMany({
    where: { clienteId },
    include: { quadra: { select: { id: true, nome: true } } },
    orderBy: { inicio: "asc" },
  });
  const agora = new Date();
  return reservas.map((reserva) => ({ ...paraResposta(reserva), status: statusEfetivo(reserva, agora) }));
}

// Filtro das reservas que ocupam algum horário do dia (dia de Brasília). Um lugar só para as
// duas agendas (a de todos e a do ADMIN) seguirem a mesma regra.
function queOcupamODia(dia: string, agora: Date) {
  const limites = limitesDoDia(dia);
  return {
    status: { notIn: STATUS_QUE_LIBERAM_HORARIO },
    // PENDENTE vencida já não ocupa o horário, mesmo que o job ainda não a tenha
    // marcado como EXPIRADA. Filtra na consulta: um GET não escreve no banco.
    NOT: { status: "PENDENTE", expiraEm: { lte: agora } },
    // Sobreposição com o dia: começa antes do fim do dia E termina depois do início.
    inicio: { lt: limites.fim },
    fim: { gt: limites.inicio },
  } satisfies Prisma.ReservaWhereInput;
}

// Agenda de uma quadra em um dia (horário de Brasília). Só as reservas que
// ocupam o horário, e sem dados do cliente: qualquer usuário logado pode ver.
export async function listarPorQuadraEDia(quadraId: number, dia: string) {
  const quadra = await prisma.quadra.findUnique({ where: { id: quadraId } });
  if (!quadra) {
    throw new AppError(404, "QUADRA_NAO_ENCONTRADA", `Quadra ${quadraId} não encontrada`);
  }

  return prisma.reserva.findMany({
    where: { quadraId, ...queOcupamODia(dia, new Date()) },
    select: { id: true, quadraId: true, inicio: true, fim: true, status: true },
    orderBy: { inicio: "asc" },
  });
}

// Agenda do dia de TODAS as quadras, só para o ADMIN (autorizar na rota). Do cliente vai
// apenas id e nome: é o que o dono precisa para saber quem jogou (e-mail e senha ficam fora).
// podeMarcarNoShow é calculado aqui, com a mesma regra do PATCH /reservas/:id/no-show, para o
// front não copiar o prazo de 24h. É só um retrato do momento: quem decide é o PATCH.
export async function agendaDoDia(dia: string, agora = new Date()) {
  const reservas = await prisma.reserva.findMany({
    where: queOcupamODia(dia, agora),
    select: {
      id: true,
      inicio: true,
      fim: true,
      status: true,
      quadra: { select: { id: true, nome: true } },
      cliente: { select: { id: true, nome: true } },
    },
    orderBy: [{ inicio: "asc" }, { quadra: { nome: "asc" } }],
  });

  return reservas.map((reserva) => {
    const situacao = reserva.status === "CONFIRMADA" ? situacaoNoShow(reserva.fim, agora) : null;
    return {
      ...reserva,
      // CONFIRMADA com 24h ou mais do fim já é REALIZADA, mesmo que o job ainda não tenha
      // gravado. Só muda a resposta: um GET não escreve no banco.
      status: situacao === "PRAZO_ENCERRADO" ? ("REALIZADA" as const) : reserva.status,
      podeMarcarNoShow: situacao === "JANELA_ABERTA",
    };
  });
}

// Cancela uma reserva PENDENTE ou CONFIRMADA. Se estava CONFIRMADA (paga), devolve
// parte do valor conforme a antecedência (ver reembolso.ts):
//   100% -> pagamento ESTORNADO
//   50%  -> pagamento ESTORNADO_PARCIAL
//   0%   -> pagamento continua PAGO (o dinheiro ficou com a arena), sem chamar o gateway
// Em todos os casos grava valorReembolsado (inclusive 0.00) para deixar registrado.
// Tudo sob a trava da linha: sem ela, um pagamento confirmado "no meio" do cancelamento
// deixaria uma reserva CANCELADA com o pagamento ainda PAGO sem passar pela regra.
export async function cancelar(id: number, usuario: UsuarioToken) {
  const resultado = await prisma.$transaction(
    async (tx): Promise<ResultadoTransacao<{ reserva: Reserva; reembolso: Reembolso | null }>> => {
      const reserva = await travarReserva(tx, id);
      if (!reserva) {
        throw new AppError(404, "RESERVA_NAO_ENCONTRADA", `Reserva ${id} não encontrada`);
      }
      if (reserva.clienteId !== usuario.id && usuario.papel !== "ADMIN") {
        throw new AppError(403, "SEM_PERMISSAO", "Você só pode cancelar as suas reservas");
      }
      const agora = new Date();
      if (reserva.inicio.getTime() <= agora.getTime()) {
        throw new AppError(409, "RESERVA_JA_INICIADA", "Não é possível cancelar uma reserva que já começou");
      }
      if (estaVencida(reserva, agora)) {
        // Corrige o status (o job ainda não tinha passado) e responde como expirada.
        await tx.reserva.update({ where: { id }, data: { status: "EXPIRADA" } });
        return {
          ok: false,
          erro: new AppError(409, "RESERVA_EXPIRADA", "Esta reserva expirou por falta de pagamento"),
        };
      }
      if (reserva.status !== "PENDENTE" && reserva.status !== "CONFIRMADA") {
        throw new AppError(
          409,
          "RESERVA_NAO_CANCELAVEL",
          `Só reservas PENDENTE ou CONFIRMADA podem ser canceladas (status atual: ${reserva.status})`,
        );
      }

      // PENDENTE não foi paga: cancela sem reembolso (reembolso: null na resposta).
      let reembolso: Reembolso | null = null;
      if (reserva.status === "CONFIRMADA") {
        const pago = await tx.pagamento.findFirst({ where: { reservaId: id, status: "PAGO" } });
        if (pago) {
          // O "agora" foi lido depois da trava: vale o momento em que o cancelamento
          // foi processado. O cálculo usa o valor PAGO, não o da reserva.
          reembolso = calcularReembolso(pago.valor, reserva.inicio, agora);
          if (reembolso.percentual > 0) {
            // Se o gateway falhar, o erro desfaz a transação inteira: a reserva continua
            // CONFIRMADA e o pagamento PAGO (nada fica pela metade).
            if (pago.transacaoId) {
              await gateway.estornar({ transacaoId: pago.transacaoId, valor: reembolso.valor });
            }
            await tx.pagamento.update({
              where: { id: pago.id },
              data: {
                status: reembolso.percentual === 100 ? "ESTORNADO" : "ESTORNADO_PARCIAL",
                estornadoEm: agora,
                valorReembolsado: reembolso.valor,
              },
            });
          } else {
            // 0%: nada a devolver, o pagamento continua PAGO. Grava 0.00 para registrar
            // que o cancelamento passou pela regra e caiu na faixa sem reembolso.
            await tx.pagamento.update({ where: { id: pago.id }, data: { valorReembolsado: reembolso.valor } });
          }
        }
      }

      const cancelada = await tx.reserva.update({ where: { id }, data: { status: "CANCELADA" } });
      return { ok: true, valor: { reserva: cancelada, reembolso } };
    },
  );

  if (!resultado.ok) throw resultado.erro;
  // Mesmo formato da reserva de antes + o campo "reembolso" (só acrescenta).
  return { ...paraResposta(resultado.valor.reserva), reembolso: resultado.valor.reembolso };
}

// ADMIN marca que o cliente não apareceu (CONFIRMADA -> NO_SHOW).
// Só dentro da janela [fim, fim + 24h) (ver finalizacao.ts). Sem reembolso: o pagamento
// continua PAGO e o valor fica com a arena. A autorização (só ADMIN) fica na rota.
// Sob a trava da linha, como pagar e cancelar: dois no-shows simultâneos ou o job de
// REALIZADA rodando ao mesmo tempo esperam um ao outro e leem o estado já gravado.
export async function marcarNoShow(id: number) {
  const resultado = await prisma.$transaction(async (tx): Promise<ResultadoTransacao<Reserva>> => {
    const reserva = await travarReserva(tx, id);
    if (!reserva) {
      throw new AppError(404, "RESERVA_NAO_ENCONTRADA", `Reserva ${id} não encontrada`);
    }
    if (reserva.status !== "CONFIRMADA") {
      throw new AppError(
        409,
        "RESERVA_NAO_MARCAVEL_NO_SHOW",
        `Só reservas CONFIRMADA podem ser marcadas como no-show (status atual: ${reserva.status})`,
      );
    }

    const situacao = situacaoNoShow(reserva.fim, new Date());
    if (situacao === "JOGO_NAO_TERMINOU") {
      throw new AppError(409, "JOGO_NAO_TERMINOU", "Só é possível marcar no-show depois que o jogo terminar");
    }
    if (situacao === "PRAZO_ENCERRADO") {
      // A regra vale na hora, sem depender do job: passou 24h do fim, então a reserva
      // já é REALIZADA. Corrige o status e responde com erro (lançado após o commit).
      await tx.reserva.update({ where: { id }, data: { status: "REALIZADA" } });
      return {
        ok: false,
        erro: new AppError(
          409,
          "PRAZO_NO_SHOW_ENCERRADO",
          "O prazo para marcar no-show (24h após o fim do jogo) acabou; a reserva foi considerada realizada",
        ),
      };
    }

    const marcada = await tx.reserva.update({ where: { id }, data: { status: "NO_SHOW" } });
    return { ok: true, valor: marcada };
  });

  if (!resultado.ok) throw resultado.erro;
  return paraResposta(resultado.valor);
}
