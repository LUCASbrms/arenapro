import { fimDoPeriodo, periodosIniciados } from "./vigencia";

// Inadimplência do plano mensal (premissas fictícias, ver docs/requisitos.md):
// - Cada mês vence 5 dias depois de começar (tolerância).
// - O aluno fica inadimplente a partir do instante do vencimento de um mês não pago.
//   1 ms antes ainda está em dia; exatamente no vencimento já está inadimplente.
// - Não há bloqueio automático: inadimplente é uma situação calculada, não um status gravado.
//
// Função pura: recebe o "agora". Não depende de o job ter criado as linhas dos meses
// novos: tudo sai da âncora (inicio da assinatura) e do último mês pago.
// Os meses são pagos em ordem (sempre o mais antigo em aberto), então "último mês pago"
// basta para saber até quando o aluno está coberto.

export const TOLERANCIA_EM_MS = 5 * 24 * 60 * 60 * 1000;

export type SituacaoFinanceira = "EM_DIA" | "INADIMPLENTE";

export function vencimentoDoPeriodo(inicioDoPeriodo: Date) {
  return new Date(inicioDoPeriodo.getTime() + TOLERANCIA_EM_MS);
}

export function resumoFinanceiro(ancora: Date, ultimoPeriodoPago: number, agora: Date) {
  // Até quando o aluno está coberto = fim do último mês pago = início do primeiro em aberto.
  const pagoAte = fimDoPeriodo(ancora, ultimoPeriodoPago);
  const vencimento = vencimentoDoPeriodo(pagoAte);
  const mesesEmAberto = Math.max(0, periodosIniciados(ancora, agora) - ultimoPeriodoPago);
  const situacao: SituacaoFinanceira = agora.getTime() >= vencimento.getTime() ? "INADIMPLENTE" : "EM_DIA";
  return {
    situacao,
    mesesEmAberto,
    // Vencimento do mês em aberto mais antigo (pode estar no futuro, dentro da tolerância).
    vencimentoEmAberto: mesesEmAberto > 0 ? vencimento : null,
  };
}
