import { requisicao } from "./cliente";
import type { ClienteComNoShow, ClienteInadimplente, ResumoSemanal } from "./tipos";

// Relatórios do dono (todas as rotas são só para ADMIN; a API confere).

// Números da última semana completa + texto. Pode levar até 10s: a API espera a IA escrever.
export function buscarResumoSemanal() {
  return requisicao<ResumoSemanal>("/relatorios/resumo-semanal");
}

export function listarInadimplentes() {
  return requisicao<ClienteInadimplente[]>("/relatorios/inadimplentes");
}

export function listarNoShows() {
  return requisicao<ClienteComNoShow[]>("/relatorios/no-shows");
}
