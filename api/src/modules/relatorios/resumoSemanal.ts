import { diaDaSemanaIso, diaEmSaoPaulo, limitesDoDia, somarDias } from "../../lib/fuso";
import type { NumerosResumoSemanal } from "../ia/cliente/ClienteIa";

// Regras puras do resumo semanal: limites da semana e texto de template.
// Recebem o "agora" como parâmetro para os testes conferirem os limites exatos.

// Premissa FICTÍCIA (não é dado de arena real, ver docs/requisitos.md): a arena funciona
// das 7h às 23h, todos os dias (RN03). Usada só para calcular a ocupação.
export const HORARIO_FUNCIONAMENTO = { abre: 7, fecha: 23 } as const;
export const HORAS_ABERTAS_POR_DIA = HORARIO_FUNCIONAMENTO.fecha - HORARIO_FUNCIONAMENTO.abre; // 16

// Última semana completa no relógio de Brasília: de segunda 00:00 (inclusive) até a segunda
// seguinte 00:00 (exclusive), antes da semana atual. Ex.: numa terça 15/12/2026 ->
// [seg 07/12 00:00, seg 14/12 00:00). Na própria segunda 00:00 a semana anterior já está completa.
export function semanaAnterior(agora: Date) {
  const hoje = diaEmSaoPaulo(agora);
  const segundaAtual = somarDias(hoje, -(diaDaSemanaIso(hoje) - 1));
  const primeiroDia = somarDias(segundaAtual, -7);
  return {
    primeiroDia, // segunda (AAAA-MM-DD)
    ultimoDia: somarDias(segundaAtual, -1), // domingo (AAAA-MM-DD)
    inicio: limitesDoDia(primeiroDia).inicio,
    fim: limitesDoDia(segundaAtual).inicio,
  };
}

// Ocupação em %, com 1 casa decimal. Sem quadras ativas, 0.
export function percentualDeOcupacao(horasOcupadas: number, horasDisponiveis: number) {
  if (horasDisponiveis <= 0) return 0;
  return Math.round((horasOcupadas / horasDisponiveis) * 1000) / 10;
}

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

// "1234.5" -> "R$ 1.234,50" (troca o espaço não separável do Intl por um espaço comum).
function reais(valor: string) {
  return moeda.format(Number(valor)).replace(/\s/g, " ");
}

// "2026-12-07" -> "07/12"
function diaMes(data: string) {
  const [, mes, dia] = data.split("-");
  return `${dia}/${mes}`;
}

function plural(n: number, singular: string, pluralTexto: string) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

// Texto usado quando a IA está desligada ou falhou. Mesmos números, escrita fixa.
export function textoDeTemplate(n: NumerosResumoSemanal) {
  return [
    `Semana de ${diaMes(n.periodo.inicio)} a ${diaMes(n.periodo.fim)}: ` +
      `${plural(n.reservas.total, "reserva", "reservas")}, ` +
      `${plural(n.noShows, "no-show", "no-shows")} e ocupação de ${decimal.format(n.ocupacao.percentual)}%.`,
    `Receita líquida de ${reais(n.receita.liquida)} ` +
      `(${reais(n.receita.reservas)} em reservas, ${reais(n.receita.mensalidades)} em mensalidades ` +
      `e ${reais(n.receita.reembolsos)} de reembolsos).`,
    n.inadimplentes.quantidade === 0
      ? "Nenhum aluno inadimplente."
      : `${plural(n.inadimplentes.quantidade, "aluno inadimplente", "alunos inadimplentes")}, ` +
        `com ${reais(n.inadimplentes.valorEmAberto)} em aberto.`,
  ].join(" ");
}
