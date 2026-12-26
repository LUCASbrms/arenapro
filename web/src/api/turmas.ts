import { requisicao } from "./cliente";
import type { AulaDaTurma, Chamada, Modalidade, RespostaConfirmacao, SituacaoNaChamada, Turma } from "./tipos";

// Turmas, aulas, confirmação de presença (aluno) e chamada (professor).
// A aula é identificada pela turma + o dia dela em Brasília (AAAA-MM-DD).

// Turmas ativas. Sem filtro: a agenda usa para marcar as horas de aula (RN09).
// Com modalidade: a tela de aulas do aluno.
export function listarTurmas(modalidade?: Modalidade) {
  const busca = modalidade ? `?${new URLSearchParams({ modalidade })}` : "";
  return requisicao<Turma[]>(`/turmas${busca}`);
}

// Só ADMIN. Capacidade e vigência são decididas pela API.
export function criarTurma(dados: { modalidade: Modalidade; professorId: number; quadraId: number; diaSemana: number; hora: number }) {
  return requisicao<Turma>("/turmas", { metodo: "POST", corpo: dados });
}

// Só as turmas do professor logado (a API tira o professor do token).
export function listarMinhasTurmas() {
  return requisicao<Turma[]>("/turmas/minhas");
}

// Próximas aulas da turma, com vagas, "eu confirmei" e se a confirmação ainda está aberta.
export function listarAulasDaTurma(turmaId: number) {
  return requisicao<AulaDaTurma[]>(`/turmas/${turmaId}/aulas`);
}

export function confirmarPresenca(turmaId: number, data: string) {
  return requisicao<RespostaConfirmacao>(`/turmas/${turmaId}/aulas/${data}/confirmacao`, { metodo: "POST" });
}

export function desconfirmarPresenca(turmaId: number, data: string) {
  return requisicao<RespostaConfirmacao>(`/turmas/${turmaId}/aulas/${data}/confirmacao`, { metodo: "DELETE" });
}

export function verChamada(turmaId: number, data: string) {
  return requisicao<Chamada>(`/turmas/${turmaId}/aulas/${data}/chamada`);
}

// Tudo ou nada: se um aluno da lista não confirmou, a API recusa e nada é gravado.
export function registrarChamada(turmaId: number, data: string, presencas: { alunoId: number; situacao: SituacaoNaChamada }[]) {
  return requisicao<Chamada>(`/turmas/${turmaId}/aulas/${data}/chamada`, { metodo: "PATCH", corpo: { presencas } });
}
