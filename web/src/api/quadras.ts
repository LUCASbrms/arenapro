import { requisicao } from "./cliente";
import type { Quadra } from "./tipos";

// Quadras ativas (rota pública, mas mandar o token não atrapalha).
export function listarQuadras() {
  return requisicao<Quadra[]>("/quadras");
}
