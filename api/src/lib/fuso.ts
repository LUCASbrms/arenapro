// Fuso horário da arena. O banco guarda instantes em UTC (timestamptz);
// este arquivo só serve para INTERPRETAR esses instantes no horário de Brasília:
// "que dia é?" e "é hora cheia?".
//
// Usa a API Intl, nativa do Node (sem biblioteca extra). O nome do fuso
// (em vez de um "-03:00" fixo) faz o código continuar certo se o horário
// de verão voltar a existir: as regras vêm da base de fusos do sistema.
export const FUSO_ARENA = "America/Sao_Paulo";

const formatador = new Intl.DateTimeFormat("en-US", {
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
    formatador.formatToParts(instante).map((p) => [p.type, Number(p.value)]),
  );
  return {
    ano: partes.year,
    mes: partes.month,
    dia: partes.day,
    hora: partes.hour,
    minuto: partes.minute,
    segundo: partes.second,
  };
}

// Diferença (em ms) entre o relógio de São Paulo e o UTC naquele instante.
// Ex.: -3h -> -10_800_000.
function deslocamentoEmMs(instante: Date) {
  const r = relogioEmSaoPaulo(instante);
  const relogioComoUtc = Date.UTC(r.ano, r.mes - 1, r.dia, r.hora, r.minuto, r.segundo);
  const instanteSemMs = instante.getTime() - instante.getUTCMilliseconds();
  return relogioComoUtc - instanteSemMs;
}

// Converte "dia X às HH:MM:SS.mmm no relógio de São Paulo" para um instante (Date em UTC).
// Date.UTC aceita dia 32, 0 etc. e ajusta o mês sozinho (útil para "dia seguinte").
export function instanteEmSaoPaulo(
  ano: number,
  mes: number,
  dia: number,
  hora = 0,
  minuto = 0,
  segundo = 0,
  milissegundo = 0,
) {
  const palpite = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo, milissegundo);
  // Primeira aproximação com o deslocamento do palpite; a segunda corrige
  // o caso raro de o deslocamento mudar entre o palpite e o resultado.
  const aproximado = palpite - deslocamentoEmMs(new Date(palpite));
  return new Date(palpite - deslocamentoEmMs(new Date(aproximado)));
}

function meiaNoiteEmSaoPaulo(ano: number, mes: number, dia: number) {
  return instanteEmSaoPaulo(ano, mes, dia);
}

// "2026-12-10" -> intervalo [00:00 do dia 10, 00:00 do dia 11) no horário de Brasília.
// Ex.: inicio = 2026-12-10T03:00:00Z, fim = 2026-12-11T03:00:00Z.
export function limitesDoDia(dia: string) {
  const [ano, mes, d] = dia.split("-").map(Number);
  return {
    inicio: meiaNoiteEmSaoPaulo(ano, mes, d),
    fim: meiaNoiteEmSaoPaulo(ano, mes, d + 1),
  };
}

// RN06: a reserva começa em hora cheia (19:00, nunca 19:30) no horário de Brasília.
export function ehHoraCheia(instante: Date) {
  const r = relogioEmSaoPaulo(instante);
  return r.minuto === 0 && r.segundo === 0 && instante.getUTCMilliseconds() === 0;
}

// "2026-12-15" -> 2 (terça). Padrão ISO 8601: 1 = segunda ... 7 = domingo
// (o mesmo do extract(isodow) do Postgres, usado nos gatilhos das turmas).
// A data já é um dia do calendário (sem hora), então não depende de fuso.
export function diaDaSemanaIso(dia: string) {
  const [ano, mes, d] = dia.split("-").map(Number);
  const domingoZero = new Date(Date.UTC(ano, mes - 1, d)).getUTCDay(); // 0 = domingo
  return domingoZero === 0 ? 7 : domingoZero;
}

// Que dia é no relógio de Brasília naquele instante, no formato AAAA-MM-DD.
export function diaEmSaoPaulo(instante: Date) {
  const r = relogioEmSaoPaulo(instante);
  return `${r.ano}-${String(r.mes).padStart(2, "0")}-${String(r.dia).padStart(2, "0")}`;
}

// "2026-12-15" + n dias -> "2026-12-15 + n" (AAAA-MM-DD). Conta no calendário, sem fuso.
export function somarDias(dia: string, n: number) {
  const [ano, mes, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, d + n)).toISOString().slice(0, 10);
}
