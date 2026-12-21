import { requisicao } from "./cliente";
import type { PropostaIa } from "./tipos";

// Manda o texto do aluno para a IA interpretar. Não grava nada: devolve uma proposta,
// e quem cria a reserva é o POST /reservas, depois que o aluno confirma.
export function interpretarPedido(texto: string) {
  return requisicao<PropostaIa>("/ia/reservas/interpretar", { metodo: "POST", corpo: { texto } });
}
