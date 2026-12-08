import { expirarReservasVencidas } from "../modules/reservas/reservas.service";
import { iniciarJobPeriodico } from "./jobPeriodico";

// Job periódico: marca como EXPIRADA as reservas PENDENTE cujo prazo de pagamento passou.
//
// Ele é a "faxina", não a garantia: a API já trata uma PENDENTE vencida como expirada
// na hora (pagar recusa, criar reserva libera o horário, a agenda não mostra).
// Se o job atrasar ou cair, nada fica errado; só o status no banco demora a ser atualizado.
//
// O trabalho é um único UPDATE idempotente, então rodar em duas instâncias da API
// ao mesmo tempo também não causa problema.
export function iniciarJobDeExpiracao(intervaloMs = 60_000) {
  return iniciarJobPeriodico("expiração", () => expirarReservasVencidas(), intervaloMs);
}
