import { realizarReservasEncerradas } from "../modules/reservas/reservas.service";
import { iniciarJobPeriodico } from "./jobPeriodico";

// Job periódico: marca como REALIZADA as reservas CONFIRMADA cujo jogo terminou há
// 24h ou mais sem que o ADMIN tenha marcado no-show.
//
// Também é faxina: se o ADMIN tentar marcar no-show depois do prazo, a API já
// corrige a reserva para REALIZADA na hora, mesmo que o job ainda não tenha passado.
// Um único UPDATE idempotente, como o job de expiração.
export function iniciarJobDeRealizacao(intervaloMs = 60_000) {
  return iniciarJobPeriodico("realização", () => realizarReservasEncerradas(), intervaloMs);
}
