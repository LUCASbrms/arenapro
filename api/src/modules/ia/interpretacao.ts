import { AppError } from "../../errors/AppError";
import { diaEmSaoPaulo, instanteEmSaoPaulo } from "../../lib/fuso";
import type { PedidoInterpretado } from "./ia.schemas";

// Regra pura: transforma o que a IA extraiu (já validado pelo Zod) em um horário de
// reserva, aplicando as mesmas regras do POST /reservas. Recebe o "agora" para os
// testes conferirem os limites sem relógio falso.

const UMA_HORA_EM_MS = 60 * 60 * 1000;
export const DURACAO_RESERVA_EM_MINUTOS = 60; // RN02

export function horarioDoPedido(pedido: PedidoInterpretado, agora: Date): { inicio: Date; fim: Date } {
  if (!pedido.entendeu || pedido.data === null || pedido.hora === null) {
    throw new AppError(
      422,
      "NAO_ENTENDI",
      'Não entendi o pedido. Diga o dia e o horário, por exemplo: "amanhã às 19h na quadra de vôlei".',
    );
  }

  // Duração não dita = padrão de 1h. Outra duração não é aceita (RN02).
  if ((pedido.duracaoMinutos ?? DURACAO_RESERVA_EM_MINUTOS) !== DURACAO_RESERVA_EM_MINUTOS) {
    throw new AppError(
      422,
      "DURACAO_NAO_SUPORTADA",
      "Cada reserva dura 1 hora (RN02). Para jogar mais tempo, faça uma reserva para cada hora.",
    );
  }

  // RN06: só hora cheia no horário de Brasília (19:00, nunca 19:30).
  if ((pedido.minuto ?? 0) !== 0) {
    throw new AppError(422, "HORA_NAO_CHEIA", "A reserva começa sempre em hora cheia (ex.: 19:00) (RN06).");
  }

  const [ano, mes, dia] = pedido.data.split("-").map(Number);
  const inicio = instanteEmSaoPaulo(ano, mes, dia, pedido.hora);
  // Proteção extra: a data precisa existir no calendário (o Zod já recusa 30/02).
  if (diaEmSaoPaulo(inicio) !== pedido.data) {
    throw new AppError(422, "NAO_ENTENDI", "Não entendi a data do pedido.");
  }
  if (inicio.getTime() <= agora.getTime()) {
    throw new AppError(422, "HORARIO_NO_PASSADO", "Não é possível reservar um horário que já passou");
  }

  return { inicio, fim: new Date(inicio.getTime() + UMA_HORA_EM_MS) };
}
