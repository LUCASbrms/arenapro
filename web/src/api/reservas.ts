import { requisicao } from "./cliente";
import type { OrigemReserva, Reserva, ReservaCancelada, ReservaDaAgenda } from "./tipos";

// Reservas que ocupam a quadra no dia (AAAA-MM-DD de Brasília).
export function listarReservasDoDia(quadraId: number, dia: string) {
  const busca = new URLSearchParams({ quadraId: String(quadraId), dia });
  return requisicao<ReservaDaAgenda[]>(`/reservas?${busca}`);
}

// inicio em ISO com fuso (o front manda em UTC, com "Z"). A API calcula o fim (+1h) e o valor.
export function criarReserva(dados: { quadraId: number; inicio: string; origem: OrigemReserva }) {
  return requisicao<Reserva>("/reservas", { metodo: "POST", corpo: dados });
}

export function listarMinhasReservas() {
  return requisicao<Reserva[]>("/reservas/minhas");
}

export function cancelarReserva(id: number) {
  return requisicao<ReservaCancelada>(`/reservas/${id}/cancelar`, { metodo: "PATCH" });
}
