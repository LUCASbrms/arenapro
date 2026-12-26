import { prisma } from "../../lib/prisma";
import { Prisma, type StatusReserva } from "../../generated/prisma/client";
import { somarDias } from "../../lib/fuso";
import { resumoFinanceiro } from "../assinaturas/inadimplencia";
import { inicioDaAula } from "../turmas/regras";
import { statusEfetivo } from "../reservas/reservas.service";
import { clienteIa } from "../ia/cliente";
import { registrarFalhaIa, type NumerosResumoSemanal } from "../ia/cliente/ClienteIa";
import { resumoGeradoSchema } from "../ia/ia.schemas";
import { consumirLimiteDaIa } from "../ia/limiteIa";
import { chaveDoResumo, guardarTexto, textoGuardado } from "./cacheResumo";
import {
  HORARIO_FUNCIONAMENTO,
  HORAS_ABERTAS_POR_DIA,
  percentualDeOcupacao,
  semanaAnterior,
  textoDeTemplate,
} from "./resumoSemanal";

// Service dos relatórios do ADMIN: só leitura, sem regra de escrita.

// Clientes com pelo menos 1 no-show, com a quantidade e a data do jogo mais recente
// em que não apareceram. Ordem: mais no-shows primeiro; empate por nome.
// Duas consultas: groupBy agrupa as reservas NO_SHOW por cliente (o Prisma não junta
// groupBy com include) e depois busca os clientes com select explícito, para a
// senha (senhaHash) nunca sair do banco.
export async function clientesComNoShow() {
  const grupos = await prisma.reserva.groupBy({
    by: ["clienteId"],
    where: { status: "NO_SHOW" },
    _count: { _all: true },
    _max: { inicio: true },
  });
  if (grupos.length === 0) return [];

  const clientes = await prisma.usuario.findMany({
    where: { id: { in: grupos.map((g) => g.clienteId) } },
    select: { id: true, nome: true, email: true },
  });
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));

  return grupos
    .map((g) => ({
      cliente: clientePorId.get(g.clienteId)!, // FK com RESTRICT: o cliente sempre existe
      quantidade: g._count._all,
      ultimoNoShow: g._max.inicio,
    }))
    .sort((a, b) => b.quantidade - a.quantidade || a.cliente.nome.localeCompare(b.cliente.nome, "pt-BR"));
}

// RF05: alunos com mensalidade do plano mensal vencida e não paga (inadimplentes).
// Um mês vence 5 dias depois de começar; a regra está em assinaturas/inadimplencia.ts.
// Só mensais ATIVOS que ainda renovam (terminaEm null): o mensal só pode ser cancelado
// em dia, então um cancelado nunca deve nada. Pacote e avulso são pagos na contratação.
//
// Não depende do job ter criado as linhas dos meses novos: a conta usa a data da
// contratação e o último mês pago. A filtragem final é feita em memória; com muitos
// alunos, valeria gravar uma coluna "pago até" na assinatura e filtrar no próprio SQL.
// Ordem: atraso mais antigo primeiro; empate por nome. Cliente com select explícito
// (a senha nunca sai do banco).
export async function clientesInadimplentes(agora = new Date()) {
  const assinaturas = await prisma.assinatura.findMany({
    where: { status: "ATIVA", terminaEm: null, plano: { tipo: "MENSAL" } },
    select: {
      id: true,
      inicio: true,
      valor: true,
      aluno: { select: { id: true, nome: true, email: true } },
      plano: { select: { codigo: true, nome: true } },
      periodos: { where: { status: "PAGO" }, select: { numero: true }, orderBy: { numero: "desc" }, take: 1 },
    },
  });

  return assinaturas
    .map((a) => ({ a, resumo: resumoFinanceiro(a.inicio, a.periodos[0]?.numero ?? 0, agora) }))
    .filter(({ resumo }) => resumo.situacao === "INADIMPLENTE")
    .map(({ a, resumo }) => ({
      cliente: a.aluno,
      assinaturaId: a.id,
      plano: a.plano,
      mesesEmAberto: resumo.mesesEmAberto,
      valorEmAberto: a.valor.mul(resumo.mesesEmAberto).toFixed(2),
      vencidoDesde: resumo.vencimentoEmAberto!, // inadimplente sempre tem mês em aberto
    }))
    .sort(
      (x, y) =>
        x.vencidoDesde.getTime() - y.vencidoDesde.getTime() || x.cliente.nome.localeCompare(y.cliente.nome, "pt-BR"),
    );
}

// ---------------------------------------------------------------------------
// Resumo semanal para o dono (ADMIN)
// ---------------------------------------------------------------------------

const TODOS_OS_STATUS: StatusReserva[] = ["PENDENTE", "CONFIRMADA", "CANCELADA", "NO_SHOW", "REALIZADA", "EXPIRADA"];

// Reservas que contam como horário usado na ocupação: as pagas (o cliente faltar no
// NO_SHOW não devolve o horário). PENDENTE de uma semana que já passou já expirou.
const STATUS_QUE_OCUPARAM = ["CONFIRMADA", "REALIZADA", "NO_SHOW"];

// Os números da semana, calculados SEMPRE pelo nosso código a partir do banco (nunca pela IA).
// Só agregados: nenhum nome, e-mail ou id de aluno sai daqui.
export async function numerosDaSemana(agora = new Date()): Promise<NumerosResumoSemanal> {
  const semana = semanaAnterior(agora);
  const naSemana = { gte: semana.inicio, lt: semana.fim };

  // Reservas por status (pelo início do jogo). Conta o status EFETIVO: se a API estava dormindo,
  // o banco ainda pode ter PENDENTE vencida ou CONFIRMADA de dias atrás. Por isso lê as linhas
  // e conta aqui, em vez de um groupBy (é uma semana só: poucas centenas de linhas).
  const reservas = await prisma.reserva.findMany({
    where: { inicio: naSemana },
    select: { status: true, expiraEm: true, fim: true },
  });
  const porStatus = Object.fromEntries(TODOS_OS_STATUS.map((s) => [s, 0])) as Record<StatusReserva, number>;
  for (const reserva of reservas) porStatus[statusEfetivo(reserva, agora)] += 1;
  const total = reservas.length;

  // Ocupação. Horas de reserva somadas no próprio SQL, recortadas aos limites da semana
  // (um jogo de domingo 23h que passa da meia-noite conta só a parte da semana).
  // Simplificação: não recorta ao horário de funcionamento (reserva às 6h também conta).
  const [linha] = await prisma.$queryRaw<{ horas: unknown }[]>`
    SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (LEAST(r.fim, ${semana.fim}) - GREATEST(r.inicio, ${semana.inicio})))), 0) / 3600 AS horas
    FROM reservas r
    JOIN quadras q ON q.id = r.quadra_id
    WHERE q.ativa
      AND r.status::text IN (${Prisma.join(STATUS_QUE_OCUPARAM)})
      AND r.inicio < ${semana.fim}
      AND r.fim > ${semana.inicio}`;
  const horasDeReserva = Number(linha?.horas ?? 0);

  // Aulas de turma também ocupam a quadra (RN09): 1h por turma ativa, se a turma já
  // existia no horário da aula daquela semana.
  const turmas = await prisma.turma.findMany({
    where: { ativa: true, quadra: { ativa: true } },
    select: { diaSemana: true, hora: true, vigenteDesde: true },
  });
  const horasDeAula = turmas.filter(
    (t) => inicioDaAula(t, somarDias(semana.primeiroDia, t.diaSemana - 1)) !== null,
  ).length;

  const quadrasAtivas = await prisma.quadra.count({ where: { ativa: true } });
  const horasOcupadas = Math.round((horasDeReserva + horasDeAula) * 10) / 10;
  const horasDisponiveis = quadrasAtivas * 7 * HORAS_ABERTAS_POR_DIA;

  // Receita: dinheiro que entrou na semana (pagoEm) menos o que foi devolvido (estornadoEm).
  // Um pagamento estornado depois continua contando como entrada na semana em que foi pago.
  const somaPaga = (filtro: Prisma.PagamentoWhereInput) =>
    prisma.pagamento.aggregate({ _sum: { valor: true }, where: { pagoEm: naSemana, ...filtro } });
  const [deReservas, deMensalidades, reembolsos] = await Promise.all([
    somaPaga({ reservaId: { not: null } }),
    somaPaga({ periodoId: { not: null } }),
    prisma.pagamento.aggregate({ _sum: { valorReembolsado: true }, where: { estornadoEm: naSemana } }),
  ]);
  const zero = new Prisma.Decimal(0);
  const receitaReservas = deReservas._sum.valor ?? zero;
  const receitaMensalidades = deMensalidades._sum.valor ?? zero;
  const valorReembolsado = reembolsos._sum.valorReembolsado ?? zero;

  // Inadimplentes: situação no momento do relatório (mesma regra do RF05), só a contagem e a soma.
  const inadimplentes = await clientesInadimplentes(agora);
  const valorEmAberto = inadimplentes.reduce((soma, i) => soma.plus(i.valorEmAberto), zero);

  const hora = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return {
    periodo: { inicio: semana.primeiroDia, fim: semana.ultimoDia },
    reservas: { total, porStatus },
    ocupacao: {
      horasOcupadas,
      horasDisponiveis,
      percentual: percentualDeOcupacao(horasOcupadas, horasDisponiveis),
      horarioFuncionamento: `${hora(HORARIO_FUNCIONAMENTO.abre)}-${hora(HORARIO_FUNCIONAMENTO.fecha)}`,
    },
    noShows: porStatus.NO_SHOW,
    receita: {
      reservas: receitaReservas.toFixed(2),
      mensalidades: receitaMensalidades.toFixed(2),
      reembolsos: valorReembolsado.toFixed(2),
      liquida: receitaReservas.plus(receitaMensalidades).minus(valorReembolsado).toFixed(2),
    },
    inadimplentes: { quantidade: inadimplentes.length, valorEmAberto: valorEmAberto.toFixed(2) },
  };
}

// GET /relatorios/resumo-semanal: números + texto. O texto vem da IA quando ela responde
// algo válido; senão, do template (geradoPorIa: false). A IA nunca derruba o relatório.
// Os números são SEMPRE recalculados no banco; só o texto da IA fica guardado em memória
// (cacheResumo.ts), para não pagar de novo por um texto sobre os mesmos números.
// usuarioId: só para o limite de uso da IA. Texto que veio do cache não gasta o limite.
export async function resumoSemanal(usuarioId: number, agora = new Date()) {
  const semana = semanaAnterior(agora);
  const numeros = await numerosDaSemana(agora);
  const periodo = { inicio: semana.inicio, fim: semana.fim };

  const chave = chaveDoResumo(semana.primeiroDia, numeros);
  const guardado = textoGuardado(chave);
  if (guardado !== undefined) return { periodo, numeros, texto: guardado, geradoPorIa: true };

  let texto = textoDeTemplate(numeros);
  let geradoPorIa = false;
  try {
    consumirLimiteDaIa(usuarioId, agora);
    const resultado = resumoGeradoSchema.safeParse(await clienteIa.escreverResumoSemanal(numeros));
    if (resultado.success) {
      texto = resultado.data.texto;
      geradoPorIa = true;
      // Só o texto da IA é guardado. O automático não: assim, se a IA falhou agora, a próxima
      // chamada tenta de novo.
      guardarTexto(chave, texto);
    } else {
      registrarFalhaIa("resumo semanal", new Error("resposta fora do schema"));
    }
  } catch (erro) {
    registrarFalhaIa("resumo semanal", erro);
  }

  return { periodo, numeros, texto, geradoPorIa };
}
