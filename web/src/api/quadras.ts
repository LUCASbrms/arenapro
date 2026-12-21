import { requisicao } from "./cliente";
import type { Quadra, Turma } from "./tipos";

// Quadras ativas (rota pública, mas mandar o token não atrapalha).
export function listarQuadras() {
  return requisicao<Quadra[]>("/quadras");
}

// Turmas ativas: a agenda usa para marcar as horas em que a quadra tem aula (RN09).
export function listarTurmas() {
  return requisicao<Turma[]>("/turmas");
}
