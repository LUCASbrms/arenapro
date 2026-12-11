import { instanteEmSaoPaulo, relogioEmSaoPaulo } from "../../lib/fuso";

// Datas de validade dos planos de aula (premissas fictícias, ver docs/requisitos.md).
// Funções puras: recebem o "agora", então os testes conferem os limites exatos sem
// relógio falso. Todo intervalo é fechado no início e aberto no fim: [inicio, fim).
// Ou seja, exatamente no instante "fim" o período (ou o plano) já acabou.

const UM_DIA_EM_MS = 24 * 60 * 60 * 1000;

// Pacote e avulso: a validade conta em dias corridos a partir do instante da contratação.
// Contratado em 10/12 às 14:00 com 30 dias -> vale até 09/01 às 14:00 (exclusivo).
// Dias de 24h: o Brasil não tem horário de verão desde 2019.
export function fimDaValidade(inicio: Date, dias: number) {
  return new Date(inicio.getTime() + dias * UM_DIA_EM_MS);
}

function diasNoMes(ano: number, mes: number) {
  // Dia 0 do mês seguinte = último dia deste mês (mes vai de 1 a 12).
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

// Mensal: soma n meses de calendário no relógio de Brasília, mantendo dia e hora.
// Quando o mês de destino não tem aquele dia, usa o último dia do mês.
// A conta parte sempre da âncora (a data da contratação), e não do período anterior:
// 31/01 -> 28/02 -> 31/03. Se partisse do anterior, escorregaria para 28/03.
export function adicionarMeses(ancora: Date, n: number) {
  const r = relogioEmSaoPaulo(ancora);
  const mesesDesdeOAnoZero = r.ano * 12 + (r.mes - 1) + n;
  const ano = Math.floor(mesesDesdeOAnoZero / 12);
  const mes = (mesesDesdeOAnoZero % 12) + 1;
  const dia = Math.min(r.dia, diasNoMes(ano, mes));
  return instanteEmSaoPaulo(ano, mes, dia, r.hora, r.minuto, r.segundo, ancora.getUTCMilliseconds());
}

// Período n do mensal (n = 1, 2, 3...): [âncora + (n - 1) meses, âncora + n meses).
export function inicioDoPeriodo(ancora: Date, numero: number) {
  return adicionarMeses(ancora, numero - 1);
}

export function fimDoPeriodo(ancora: Date, numero: number) {
  return adicionarMeses(ancora, numero);
}

// Quantos períodos do mensal já começaram até "agora" (inclusive o que está em curso).
// Antes da âncora: 0. Exatamente no início do período 2: 2.
export function periodosIniciados(ancora: Date, agora: Date) {
  if (agora.getTime() < ancora.getTime()) return 0;
  let n = 1;
  while (fimDoPeriodo(ancora, n).getTime() <= agora.getTime()) n += 1;
  return n;
}

// Uma assinatura vale enquanto está ATIVA e não chegou ao terminaEm (null = mensal que
// continua renovando). A regra vale na hora: ATIVA com terminaEm no passado já é tratada
// como encerrada, mesmo que o job ainda não tenha gravado ENCERRADA.
export function estaVigente(
  assinatura: { status: "ATIVA" | "ENCERRADA"; terminaEm: Date | null },
  agora: Date,
) {
  if (assinatura.status !== "ATIVA") return false;
  return assinatura.terminaEm === null || agora.getTime() < assinatura.terminaEm.getTime();
}
