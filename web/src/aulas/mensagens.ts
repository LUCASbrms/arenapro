import { ErroApi, mensagemDoErro } from "../api/cliente";

// Traduz os erros da confirmação de presença em mensagens para o aluno. A regra continua
// na API: o front só escolhe as palavras e se mostra o atalho para a página de planos.

// Erros que se resolvem contratando (ou renovando) um plano.
const CODIGOS_DE_PLANO: Record<string, string> = {
  SEM_PLANO_ATIVO: "Você não tem um plano ativo. Para confirmar presença em aulas, contrate um plano.",
  SEM_CREDITO: "Seus créditos de aula deste período acabaram.",
  AULA_FORA_DO_PERIODO: "Esta aula é depois do fim do período do seu plano, então o crédito atual não vale para ela.",
};

export const MENSAGEM_AULA_LOTADA = "Que pena, essa aula lotou. Tente outro dia ou outra turma.";

export function mensagemDaConfirmacao(erro: unknown): { texto: string; atalhoParaPlanos: boolean } {
  if (erro instanceof ErroApi) {
    if (erro.codigo in CODIGOS_DE_PLANO) return { texto: CODIGOS_DE_PLANO[erro.codigo], atalhoParaPlanos: true };
    if (erro.codigo === "AULA_LOTADA") return { texto: MENSAGEM_AULA_LOTADA, atalhoParaPlanos: false };
  }
  return { texto: mensagemDoErro(erro), atalhoParaPlanos: false };
}

// Depois destes erros, a lista de aulas na tela está desatualizada (vagas, prazo, "eu
// confirmei"): vale buscar de novo.
export function erroDesatualizaAulas(erro: unknown) {
  return erro instanceof ErroApi && ["AULA_LOTADA", "PRAZO_CONFIRMACAO_ENCERRADO", "JA_CONFIRMADO", "NAO_CONFIRMADO"].includes(erro.codigo);
}
