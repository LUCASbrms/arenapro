import { requisicao } from "./cliente";
import type { Pagamento } from "./tipos";

// Paga uma reserva PENDENTE no gateway simulado. Aprovado -> a reserva vira CONFIRMADA.
export function pagarReserva(reservaId: number) {
  return requisicao<Pagamento>("/pagamentos", { metodo: "POST", corpo: { reservaId } });
}
