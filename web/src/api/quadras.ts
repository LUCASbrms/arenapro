import { requisicao } from "./cliente";
import type { Modalidade, Quadra } from "./tipos";

// Quadras ativas (rota pública, mas mandar o token não atrapalha).
export function listarQuadras() {
  return requisicao<Quadra[]>("/quadras");
}

// Painel do ADMIN: inclui as desativadas.
export function listarTodasAsQuadras() {
  return requisicao<Quadra[]>("/quadras?incluirInativas=true");
}

// Daqui para baixo, só ADMIN (a API confere o papel).
export type DadosDaQuadra = { nome: string; modalidades: Modalidade[]; coberta: boolean };

export function criarQuadra(dados: DadosDaQuadra) {
  return requisicao<Quadra>("/quadras", { metodo: "POST", corpo: dados });
}

export function editarQuadra(id: number, dados: DadosDaQuadra) {
  return requisicao<Quadra>(`/quadras/${id}`, { metodo: "PATCH", corpo: dados });
}

// DELETE só marca a quadra como inativa (soft delete). Responde 204, sem corpo.
export function desativarQuadra(id: number) {
  return requisicao<null>(`/quadras/${id}`, { metodo: "DELETE" });
}

export function reativarQuadra(id: number) {
  return requisicao<Quadra>(`/quadras/${id}/reativar`, { metodo: "PATCH" });
}
