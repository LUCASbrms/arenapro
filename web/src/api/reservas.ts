import { requisicao } from "./cliente";
import type { OrigemReserva, Reserva, ReservaCancelada, ReservaDaAgenda, ReservaDoAdmin } from "./tipos";

// Reservas que ocupam a quadra no dia (AAAA-MM-DD de Brasília).
export function listarReservasDoDia(quadraId: number, dia: string) {
  const busca = new URLSearchParams({ quadraId: String(quadraId), dia });
  return requisicao<ReservaDaAgenda[]>(`/reservas?${busca}`);
}

// inicio em ISO com fuso (o front manda em UTC, com "Z"). A API calcula o fim (+1h) e o valor.
export function criarReserva(dados: { quadraId: number; inicio: string; origem: OrigemReserva }) {
  return requisicao<Reserva>("/reservas", { metodo: "POST", corpo: dados });
}

// Só ADMIN: todas as quadras do dia, com o nome do cliente.
export function listarAgendaDoDia(dia: string) {
  return requisicao<ReservaDoAdmin[]>(`/reservas/agenda?${new URLSearchParams({ dia })}`);
}

// Só ADMIN: o cliente não apareceu (até 24h depois do fim do jogo).
export function marcarNoShow(id: number) {
  return requisicao<Reserva>(`/reservas/${id}/no-show`, { metodo: "PATCH" });
}

export function listarMinhasReservas() {
  return requisicao<Reserva[]>("/reservas/minhas");
}

export function cancelarReserva(id: number) {
  return requisicao<ReservaCancelada>(`/reservas/${id}/cancelar`, { metodo: "PATCH" });
}
