import { requisicao } from "./cliente";
import type { Professor } from "./tipos";

// Professores para o formulário de turma (só ADMIN; a API devolve apenas id e nome).
export function listarProfessores() {
  return requisicao<Professor[]>("/professores");
}
