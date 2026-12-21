// Tudo o que o front mostra de data e hora sai no horário de Brasília, não importa o fuso
// do celular de quem usa (um aluno viajando continua vendo o horário da arena).
// A API responde em UTC; aqui convertemos com a API Intl do navegador (sem biblioteca).
// É a mesma ideia do api/src/lib/fuso.ts, escrita de novo porque o front não importa código da API.

export const FUSO_ARENA = "America/Sao_Paulo";

const partesFormatador = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO_ARENA,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

// O que um relógio em São Paulo mostra naquele instante.
export function relogioEmSaoPaulo(instante: Date) {
  const partes = Object.fromEntries(
    partesFormatador.formatToParts(instante).map((p) => [p.type, Number(p.value)]),
  );
  return { ano: partes.year, mes: partes.month, dia: partes.day, hora: partes.hour, minuto: partes.minute, segundo: partes.second };
}

// Diferença entre o relógio de São Paulo e o UTC naquele instante (ex.: -3h).
function deslocamentoEmMs(instante: Date) {
  const r = relogioEmSaoPaulo(instante);
  const relogioComoUtc = Date.UTC(r.ano, r.mes - 1, r.dia, r.hora, r.minuto, r.segundo);
  return relogioComoUtc - (instante.getTime() - instante.getUTCMilliseconds());
}

// "2026-12-22" às 19h em Brasília -> instante (Date). Ex.: 2026-12-22T22:00:00.000Z.
// Usa o nome do fuso (e não um "-03:00" fixo): continua certo se o horário de verão voltar.
export function instanteEmSaoPaulo(dia: string, hora: number) {
  const [ano, mes, d] = dia.split("-").map(Number);
  const palpite = Date.UTC(ano, mes - 1, d, hora);
  const aproximado = palpite - deslocamentoEmMs(new Date(palpite));
  return new Date(palpite - deslocamentoEmMs(new Date(aproximado)));
}

// Que dia é em Brasília naquele instante (AAAA-MM-DD).
export function diaEmSaoPaulo(instante: Date) {
  const r = relogioEmSaoPaulo(instante);
  return `${r.ano}-${String(r.mes).padStart(2, "0")}-${String(r.dia).padStart(2, "0")}`;
}

// "2026-12-31" + 1 -> "2027-01-01". Conta no calendário, sem fuso.
export function somarDias(dia: string, n: number) {
  const [ano, mes, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, d + n)).toISOString().slice(0, 10);
}

// 1 = segunda ... 7 = domingo (ISO 8601, igual à API e ao diaSemana das turmas).
export function diaDaSemanaIso(dia: string) {
  const [ano, mes, d] = dia.split("-").map(Number);
  const domingoZero = new Date(Date.UTC(ano, mes - 1, d)).getUTCDay();
  return domingoZero === 0 ? 7 : domingoZero;
}

const formatoHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_ARENA, hour: "2-digit", minute: "2-digit" });
const formatoData = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_ARENA, weekday: "short", day: "2-digit", month: "2-digit" });

// "19:00"
export function formatarHora(instante: string | Date) {
  return formatoHora.format(new Date(instante));
}

// "ter., 22/12"
export function formatarData(instante: string | Date) {
  return formatoData.format(new Date(instante));
}

// "ter., 22/12 às 19:00"
export function formatarDataHora(instante: string | Date) {
  return `${formatarData(instante)} às ${formatarHora(instante)}`;
}

// Um dia do calendário (AAAA-MM-DD) para o seletor de dias: "ter., 22/12".
// Meio-dia em Brasília, para nunca cair no dia vizinho.
export function formatarDia(dia: string) {
  return formatarData(instanteEmSaoPaulo(dia, 12));
}

// "100.00" -> "R$ 100,00"
const formatoMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function formatarReais(valor: string) {
  return formatoMoeda.format(Number(valor));
}
