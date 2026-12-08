// Finalização de reservas CONFIRMADAS depois do jogo: NO_SHOW ou REALIZADA.
// Premissas fictícias (ver docs/requisitos.md):
// - O ADMIN pode marcar NO_SHOW a partir do fim do jogo, por até 24h: janela [fim, fim + 24h).
//   Exatamente no fim já pode; exatamente 24h depois do fim já não pode mais.
// - A partir de fim + 24h, a reserva CONFIRMADA sem marcação vira REALIZADA.
// A janela é fechada no início e aberta no fim (como o tstzrange '[)' das reservas):
// assim o ADMIN e o job nunca valem no mesmo instante.
//
// Função pura: recebe o "agora", então os testes conferem os limites exatos sem
// relógio falso. A mesma constante é usada pelo job (realizarReservasEncerradas).

export const PRAZO_NO_SHOW_EM_MS = 24 * 60 * 60 * 1000;

export type SituacaoNoShow = "JOGO_NAO_TERMINOU" | "JANELA_ABERTA" | "PRAZO_ENCERRADO";

export function situacaoNoShow(fim: Date, agora: Date): SituacaoNoShow {
  const desdeOFim = agora.getTime() - fim.getTime();
  if (desdeOFim < 0) return "JOGO_NAO_TERMINOU";
  if (desdeOFim < PRAZO_NO_SHOW_EM_MS) return "JANELA_ABERTA";
  return "PRAZO_ENCERRADO";
}

// Limite usado na consulta do job: CONFIRMADA com fim <= este instante já é REALIZADA.
export function limiteParaRealizar(agora: Date) {
  return new Date(agora.getTime() - PRAZO_NO_SHOW_EM_MS);
}
