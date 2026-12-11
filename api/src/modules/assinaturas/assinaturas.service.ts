import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { Prisma } from "../../generated/prisma/client";
import type { Assinatura, Pagamento, PeriodoAssinatura, Plano } from "../../generated/prisma/client";
import type { UsuarioToken } from "../../lib/jwt";
import { gateway, GATEWAY_ATUAL } from "../pagamentos/gateway";
import { pagamentoParaResposta } from "../pagamentos/pagamentos.service";
import type { ResultadoTransacao } from "../reservas/reservas.service";
import { estaVigente, fimDaValidade, fimDoPeriodo, inicioDoPeriodo, periodosIniciados } from "./vigencia";
import { resumoFinanceiro, vencimentoDoPeriodo } from "./inadimplencia";

// Service das assinaturas de planos de aula: regras de negócio + Prisma, sem Express.
//
// Ciclo de vida:
//   contratar (cobra na hora)          -> ATIVA
//   pacote/avulso chega ao terminaEm   -> ENCERRADA
//   mensal cancelado (terminaEm = fim do período atual) chega ao terminaEm -> ENCERRADA
// "Inadimplente" não é status: é calculado na leitura (inadimplencia.ts).

type AssinaturaComPlano = Assinatura & { plano: Plano };
type AssinaturaCompleta = AssinaturaComPlano & { periodos: PeriodoAssinatura[] };

// ---------------------------------------------------------------------------
// Formato de resposta
// ---------------------------------------------------------------------------

// Dados do período n calculados a partir da assinatura (o que seria gravado no banco).
function dadosDoPeriodo(assinatura: AssinaturaComPlano, numero: number) {
  const inicio = inicioDoPeriodo(assinatura.inicio, numero);
  return {
    assinaturaId: assinatura.id,
    numero,
    inicio,
    fim: fimDoPeriodo(assinatura.inicio, numero),
    aulasIncluidas: assinatura.aulasPorPeriodo,
    valor: assinatura.valor,
    venceEm: vencimentoDoPeriodo(inicio),
  };
}

type PeriodoParaResposta = Omit<PeriodoAssinatura, "id" | "criadoEm" | "atualizadoEm"> & { id: number | null };

function periodoParaResposta(p: PeriodoParaResposta) {
  return {
    id: p.id,
    numero: p.numero,
    inicio: p.inicio,
    fim: p.fim,
    aulasIncluidas: p.aulasIncluidas,
    aulasUsadas: p.aulasUsadas,
    saldo: p.aulasIncluidas - p.aulasUsadas, // créditos de aula que ainda dá para usar neste período
    valor: p.valor.toFixed(2),
    status: p.status,
    venceEm: p.venceEm,
  };
}

// Um GET não grava no banco. Se o mês novo do mensal já começou e o job ainda não criou
// a linha (atraso de até 1 min), o período atual é montado a partir das regras (id null).
function periodoAtual(assinatura: AssinaturaCompleta, agora: Date) {
  const numero = assinatura.plano.tipo === "MENSAL" ? periodosIniciados(assinatura.inicio, agora) : 1;
  const salvo = assinatura.periodos.find((p) => p.numero === numero);
  if (salvo) return periodoParaResposta(salvo);
  return periodoParaResposta({ ...dadosDoPeriodo(assinatura, numero), id: null, aulasUsadas: 0, status: "PENDENTE" });
}

function ultimoPeriodoPago(periodos: Pick<PeriodoAssinatura, "numero" | "status">[]) {
  return Math.max(0, ...periodos.filter((p) => p.status === "PAGO").map((p) => p.numero));
}

export function paraResposta(assinatura: AssinaturaCompleta, agora: Date) {
  const vigente = estaVigente(assinatura, agora);
  const ehMensal = assinatura.plano.tipo === "MENSAL";

  let financeiro = null;
  if (ehMensal && vigente) {
    const resumo = resumoFinanceiro(assinatura.inicio, ultimoPeriodoPago(assinatura.periodos), agora);
    financeiro = { ...resumo, valorEmAberto: assinatura.valor.mul(resumo.mesesEmAberto).toFixed(2) };
  }

  return {
    id: assinatura.id,
    plano: {
      id: assinatura.plano.id,
      codigo: assinatura.plano.codigo,
      nome: assinatura.plano.nome,
      tipo: assinatura.plano.tipo,
    },
    // Vencida que o job ainda não marcou já aparece como ENCERRADA (a regra vale na hora).
    status: vigente ? "ATIVA" : "ENCERRADA",
    valor: assinatura.valor.toFixed(2),
    aulasPorPeriodo: assinatura.aulasPorPeriodo,
    inicio: assinatura.inicio,
    terminaEm: assinatura.terminaEm,
    canceladaEm: assinatura.canceladaEm,
    renovaAutomaticamente: ehMensal && vigente && assinatura.terminaEm === null,
    periodoAtual: vigente ? periodoAtual(assinatura, agora) : null, // sem plano vigente, saldo 0
    financeiro, // só no mensal vigente; pacote e avulso são pagos na contratação
  };
}

// ---------------------------------------------------------------------------
// Peças reaproveitadas (job, pagar, cancelar)
// ---------------------------------------------------------------------------

// Cria as linhas dos meses do mensal que já começaram e ainda não existem no banco
// (se o servidor ficou fora do ar, cria todos os que faltam de uma vez).
// Os meses novos nascem PENDENTE, com os créditos valendo mesmo sem pagamento (sem bloqueio).
// Idempotente: skipDuplicates (ON CONFLICT DO NOTHING) em cima do UNIQUE (assinatura, numero),
// então o job e um pagamento criando o mesmo mês ao mesmo tempo não duplicam nada.
// Mensal cancelado não ganha mês que comece no terminaEm ou depois.
export async function garantirPeriodos(tx: Prisma.TransactionClient, assinatura: AssinaturaComPlano, agora: Date) {
  if (assinatura.plano.tipo !== "MENSAL" || !estaVigente(assinatura, agora)) return 0;

  const { _max } = await tx.periodoAssinatura.aggregate({
    where: { assinaturaId: assinatura.id },
    _max: { numero: true },
  });
  const novos = [];
  for (let n = (_max.numero ?? 0) + 1; n <= periodosIniciados(assinatura.inicio, agora); n += 1) {
    const dados = dadosDoPeriodo(assinatura, n);
    if (assinatura.terminaEm && dados.inicio.getTime() >= assinatura.terminaEm.getTime()) break;
    novos.push(dados);
  }
  if (novos.length === 0) return 0;

  const { count } = await tx.periodoAssinatura.createMany({ data: novos, skipDuplicates: true });
  return count;
}

// Usado pelo job (jobs/renovarAssinaturas.ts). Duas faxinas idempotentes:
// 1) ATIVA com terminaEm <= agora -> ENCERRADA (a API já trata como encerrada na hora);
// 2) cria os meses novos dos mensais que ainda renovam.
export async function renovarAssinaturas(agora = new Date()) {
  const encerradas = await prisma.assinatura.updateMany({
    where: { status: "ATIVA", terminaEm: { lte: agora } },
    data: { status: "ENCERRADA" },
  });

  // Só os mensais sem nenhum período que termine depois de agora (o mês atual ainda não existe).
  const semMesAtual = await prisma.assinatura.findMany({
    where: { status: "ATIVA", plano: { tipo: "MENSAL" }, periodos: { none: { fim: { gt: agora } } } },
    include: { plano: true },
  });
  let criados = 0;
  for (const assinatura of semMesAtual) {
    criados += await garantirPeriodos(prisma, assinatura, agora);
  }
  return encerradas.count + criados;
}

// SELECT ... FOR UPDATE na linha da assinatura (mesmo padrão do travarReserva).
// Pagar e cancelar a mesma assinatura ao mesmo tempo: a segunda espera a primeira
// terminar e lê o estado já atualizado.
export async function travarAssinatura(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT id FROM assinaturas WHERE id = ${id} FOR UPDATE`;
  return tx.assinatura.findUnique({ where: { id }, include: { plano: true } });
}

function erroDeAssinaturaEncerrada() {
  return new AppError(409, "ASSINATURA_ENCERRADA", "Esta assinatura já terminou");
}

// Busca, trava e confere dono e vigência: o começo comum de pagar e cancelar.
// Se a assinatura venceu e o job ainda não passou, corrige o status para ENCERRADA
// e devolve o erro para ser lançado depois do commit (ResultadoTransacao).
async function travarVigente(
  tx: Prisma.TransactionClient,
  id: number,
  usuario: UsuarioToken,
  permitirAdmin: boolean,
  agora: Date,
): Promise<ResultadoTransacao<AssinaturaComPlano>> {
  const assinatura = await travarAssinatura(tx, id);
  if (!assinatura) {
    throw new AppError(404, "ASSINATURA_NAO_ENCONTRADA", `Assinatura ${id} não encontrada`);
  }
  const ehDono = assinatura.alunoId === usuario.id;
  if (!ehDono && !(permitirAdmin && usuario.papel === "ADMIN")) {
    throw new AppError(403, "SEM_PERMISSAO", "Você só pode alterar as suas assinaturas");
  }
  if (!estaVigente(assinatura, agora)) {
    if (assinatura.status === "ATIVA") {
      await tx.assinatura.update({ where: { id }, data: { status: "ENCERRADA" } });
    }
    return { ok: false, erro: erroDeAssinaturaEncerrada() };
  }
  return { ok: true, valor: assinatura };
}

async function buscarCompleta(id: number) {
  return prisma.assinatura.findUniqueOrThrow({
    where: { id },
    include: { plano: true, periodos: { orderBy: { numero: "asc" } } },
  });
}

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

// Contratar = cobrar na hora (num passo só): não existe assinatura "aguardando pagamento",
// então não há o que expirar.
//
// Concorrência (contratar duas vezes ao mesmo tempo): o INSERT da assinatura vem ANTES da
// chamada ao gateway. O índice único parcial "assinaturas_uma_ativa_por_aluno" faz o
// segundo INSERT esperar o commit do primeiro: se o primeiro gravou, o segundo falha com
// P2002 -> 409 (e nunca chega a cobrar); se o primeiro foi desfeito (gateway recusou),
// o segundo segue normalmente.
//
// Gateway recusou: a transação inteira é desfeita (402) e nada fica gravado. Diferente do
// pagamento de reserva, a tentativa recusada não fica no histórico: sem assinatura não há
// período para ligar o pagamento CANCELADO. Limitação consciente, como na reserva: se o
// gateway aprovar e o banco falhar depois, a cobrança não fica registrada (um gateway real
// pediria webhook e conciliação).
export async function contratar(alunoId: number, planoId: number) {
  const plano = await prisma.plano.findUnique({ where: { id: planoId } });
  if (!plano || !plano.ativo) {
    throw new AppError(404, "PLANO_NAO_ENCONTRADO", `Plano ${planoId} não encontrado`);
  }

  const { assinaturaId, pagamento } = await prisma.$transaction(async (tx) => {
    const agora = new Date();

    // Uma ATIVA vencida que o job ainda não encerrou ocuparia o índice único:
    // encerra as do aluno antes de inserir (mesma ideia das reservas expiradas).
    await tx.assinatura.updateMany({
      where: { alunoId, status: "ATIVA", terminaEm: { lte: agora } },
      data: { status: "ENCERRADA" },
    });

    let assinatura: Assinatura;
    try {
      assinatura = await tx.assinatura.create({
        data: {
          alunoId,
          planoId,
          valor: plano.valor, // o valor vem do catálogo, nunca do cliente
          aulasPorPeriodo: plano.aulas,
          inicio: agora,
          // Pacote/avulso: fim da validade. Mensal: null (renova até ser cancelado).
          terminaEm: plano.tipo === "PACOTE" ? fimDaValidade(agora, plano.validadeDias!) : null,
        },
      });
    } catch (erro) {
      if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
        throw new AppError(409, "PLANO_JA_ATIVO", "Você já tem um plano ativo");
      }
      throw erro;
    }

    const cobranca = await gateway.cobrar({ valor: plano.valor.toFixed(2), referencia: `assinatura-${assinatura.id}` });
    if (!cobranca.aprovado) {
      // Lançar aqui desfaz a transação: a assinatura não fica gravada.
      throw new AppError(402, "PAGAMENTO_RECUSADO", `Pagamento recusado: ${cobranca.motivo}`);
    }

    const periodo = await tx.periodoAssinatura.create({
      data: {
        assinaturaId: assinatura.id,
        numero: 1,
        inicio: agora,
        // Pacote: o período é a validade inteira. Mensal: até o mesmo dia e hora do mês seguinte.
        fim: assinatura.terminaEm ?? fimDoPeriodo(agora, 1),
        aulasIncluidas: plano.aulas,
        valor: plano.valor,
        status: "PAGO",
        venceEm: vencimentoDoPeriodo(agora),
      },
    });
    const pagamento = await tx.pagamento.create({
      data: {
        periodoId: periodo.id,
        valor: plano.valor,
        status: "PAGO",
        gateway: GATEWAY_ATUAL,
        transacaoId: cobranca.transacaoId,
        pagoEm: agora,
      },
    });
    return { assinaturaId: assinatura.id, pagamento };
  });

  return {
    assinatura: paraResposta(await buscarCompleta(assinaturaId), new Date()),
    pagamento: pagamentoParaResposta(pagamento),
  };
}

// Histórico de assinaturas do aluno, da mais recente para a mais antiga.
export async function listarDoAluno(alunoId: number) {
  const assinaturas = await prisma.assinatura.findMany({
    where: { alunoId },
    include: { plano: true, periodos: { orderBy: { numero: "asc" } } },
    orderBy: { inicio: "desc" },
  });
  const agora = new Date();
  return assinaturas.map((a) => paraResposta(a, agora));
}

// Paga o mês em aberto mais antigo do mensal (pagamento manual: o aluno paga cada mês).
// Só o dono paga. Pacote e avulso já foram pagos na contratação -> 409 NADA_A_PAGAR.
// Tudo com a linha da assinatura travada; o índice "pagamentos_um_pago_por_periodo"
// é a rede de segurança no banco.
export async function pagar(id: number, usuario: UsuarioToken) {
  const resultado = await prisma.$transaction(
    async (tx): Promise<ResultadoTransacao<{ pagamento: Pagamento; periodo: PeriodoAssinatura }>> => {
      const agora = new Date();
      const travada = await travarVigente(tx, id, usuario, false, agora);
      if (!travada.ok) return travada;
      const assinatura = travada.valor;

      // Não depende do job: cria aqui os meses que já começaram e ainda não existem.
      await garantirPeriodos(tx, assinatura, agora);
      const periodo = await tx.periodoAssinatura.findFirst({
        where: { assinaturaId: id, status: "PENDENTE" },
        orderBy: { numero: "asc" },
      });
      if (!periodo) {
        throw new AppError(409, "NADA_A_PAGAR", "Não há mensalidade em aberto nesta assinatura");
      }

      const cobranca = await gateway.cobrar({ valor: periodo.valor.toFixed(2), referencia: `periodo-${periodo.id}` });
      if (!cobranca.aprovado) {
        // Guarda a tentativa recusada (histórico) e o mês continua PENDENTE.
        await tx.pagamento.create({
          data: {
            periodoId: periodo.id,
            valor: periodo.valor,
            status: "CANCELADO",
            gateway: GATEWAY_ATUAL,
            transacaoId: cobranca.transacaoId,
          },
        });
        return {
          ok: false,
          erro: new AppError(402, "PAGAMENTO_RECUSADO", `Pagamento recusado: ${cobranca.motivo}`),
        };
      }

      const pagamento = await tx.pagamento.create({
        data: {
          periodoId: periodo.id,
          valor: periodo.valor, // o valor vem do período, nunca do cliente
          status: "PAGO",
          gateway: GATEWAY_ATUAL,
          transacaoId: cobranca.transacaoId,
          pagoEm: agora,
        },
      });
      const pago = await tx.periodoAssinatura.update({ where: { id: periodo.id }, data: { status: "PAGO" } });
      return { ok: true, valor: { pagamento, periodo: pago } };
    },
  );

  if (!resultado.ok) throw resultado.erro;
  return {
    pagamento: pagamentoParaResposta(resultado.valor.pagamento),
    periodo: periodoParaResposta(resultado.valor.periodo),
  };
}

// Cancela um mensal: ele deixa de renovar e vale até o fim do período atual (terminaEm).
// Sem reembolso. Só com tudo em dia (nenhum mês que já começou sem pagamento).
// Pacote e avulso não são canceláveis. Dono ou ADMIN.
export async function cancelar(id: number, usuario: UsuarioToken) {
  const resultado = await prisma.$transaction(async (tx): Promise<ResultadoTransacao<number>> => {
    const agora = new Date();
    const travada = await travarVigente(tx, id, usuario, true, agora);
    if (!travada.ok) return travada;
    const assinatura = travada.valor;

    if (assinatura.plano.tipo !== "MENSAL") {
      throw new AppError(409, "PLANO_NAO_CANCELAVEL", "Pacote e aula avulsa não podem ser cancelados");
    }
    if (assinatura.terminaEm !== null) {
      throw new AppError(409, "ASSINATURA_JA_CANCELADA", "Esta assinatura já foi cancelada");
    }

    await garantirPeriodos(tx, assinatura, agora);
    const emAberto = await tx.periodoAssinatura.count({ where: { assinaturaId: id, status: "PENDENTE" } });
    if (emAberto > 0) {
      throw new AppError(
        409,
        "MENSALIDADE_EM_ABERTO",
        "Pague as mensalidades em aberto antes de cancelar o plano",
      );
    }

    // Em dia: o mês atual está pago. A assinatura termina no fim dele.
    await tx.assinatura.update({
      where: { id },
      data: { terminaEm: fimDoPeriodo(assinatura.inicio, periodosIniciados(assinatura.inicio, agora)), canceladaEm: agora },
    });
    return { ok: true, valor: id };
  });

  if (!resultado.ok) throw resultado.erro;
  return paraResposta(await buscarCompleta(id), new Date());
}
