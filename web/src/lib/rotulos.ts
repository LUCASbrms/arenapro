import type { Modalidade, StatusReserva } from "../api/tipos";

// Nomes em português para mostrar na tela (a API usa os códigos dos enums).
// Ficam aqui porque a agenda, as aulas e a chamada usam os mesmos.

export const NOMES_MODALIDADE: Record<Modalidade, string> = {
  VOLEI: "Vôlei",
  FUTEVOLEI: "Futevôlei",
  BEACH_TENNIS: "Beach tennis",
  FUNCIONAL: "Funcional",
  BEACH_TENNIS_KIDS: "Beach tennis kids",
};

// Situação da reserva: texto e cor do selo (minhas reservas, agenda do ADMIN e painel).
export const NOMES_STATUS_RESERVA: Record<StatusReserva, string> = {
  PENDENTE: "Aguardando pagamento",
  CONFIRMADA: "Confirmada",
  REALIZADA: "Realizada",
  NO_SHOW: "Não compareceu",
  CANCELADA: "Cancelada",
  EXPIRADA: "Expirada",
};

export const ESTILOS_STATUS_RESERVA: Record<StatusReserva, string> = {
  PENDENTE: "bg-areia-200 text-stone-800",
  CONFIRMADA: "bg-mar-100 text-mar-800",
  REALIZADA: "bg-stone-100 text-stone-600",
  NO_SHOW: "bg-red-50 text-red-700",
  CANCELADA: "bg-stone-100 text-stone-500",
  EXPIRADA: "bg-stone-100 text-stone-500",
};

// Índice = diaSemana ISO da turma (1 = segunda ... 7 = domingo). A posição 0 não é usada.
export const DIAS_DA_SEMANA = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

// "terça, 19:00": o horário fixo de uma turma, no relógio de Brasília.
export function horarioDaTurma(turma: { diaSemana: number; hora: number }) {
  return `${DIAS_DA_SEMANA[turma.diaSemana]}, ${String(turma.hora).padStart(2, "0")}:00`;
}

// 1 -> "1 crédito", 3 -> "3 créditos", 0 -> "nenhum crédito".
export function textoDeCreditos(quantidade: number) {
  if (quantidade === 0) return "nenhum crédito";
  return quantidade === 1 ? "1 crédito" : `${quantidade} créditos`;
}
