import type { Assinatura, Financeiro, Plano } from "../api/tipos";
import { formatarData, formatarReais } from "../lib/fuso";

// Textos das telas de plano. Funções puras: só formatam o que a API mandou (o front não
// calcula vigência, créditos nem inadimplência; isso é regra da API).
// Testadas em textos.test.ts.

export const AVISO_PAGAMENTO_SIMULADO =
  "Pagamento simulado: este é um projeto de portfólio e nenhum valor é cobrado de verdade.";

// "4 aulas por mês, renova todo mês" ou "10 aulas para usar em 60 dias".
export function descricaoDoPlano(plano: Plano) {
  const aulas = plano.aulas === 1 ? "1 aula" : `${plano.aulas} aulas`;
  if (plano.tipo === "MENSAL") return `${aulas} por mês. Renova todo mês até você cancelar.`;
  return `${aulas} para usar em ${plano.validadeDias} dias.`;
}

// "R$ 120,00 por mês" ou "R$ 350,00".
export function precoDoPlano(plano: Pick<Plano, "tipo" | "valor">) {
  return plano.tipo === "MENSAL" ? `${formatarReais(plano.valor)} por mês` : formatarReais(plano.valor);
}

// Até quando o plano vale.
export function textoDaValidade(assinatura: Assinatura) {
  if (assinatura.plano.tipo === "PACOTE") {
    return assinatura.terminaEm ? `Válido até ${formatarData(assinatura.terminaEm)}.` : "";
  }
  if (assinatura.renovaAutomaticamente) return "Renova todo mês. Cada mês é pago à parte, aqui nesta tela.";
  return `Cancelado: vale até ${formatarData(assinatura.terminaEm!)} e não renova.`;
}

export type TomFinanceiro = "ok" | "atencao" | "atraso";

// Situação da mensalidade, a partir do resumo que a API calculou.
export function textoDoFinanceiro(financeiro: Financeiro): { tom: TomFinanceiro; texto: string } {
  const { mesesEmAberto, valorEmAberto, vencimentoEmAberto, situacao } = financeiro;
  if (mesesEmAberto === 0) return { tom: "ok", texto: "Mensalidade em dia." };

  const meses = mesesEmAberto === 1 ? "1 mês em aberto" : `${mesesEmAberto} meses em aberto`;
  const vencimento = vencimentoEmAberto ? formatarData(vencimentoEmAberto) : "";
  if (situacao === "INADIMPLENTE") {
    return { tom: "atraso", texto: `Mensalidade atrasada: ${meses} (${formatarReais(valorEmAberto)}), vencida desde ${vencimento}.` };
  }
  return { tom: "atencao", texto: `${meses} (${formatarReais(valorEmAberto)}). Pague até ${vencimento}.` };
}
