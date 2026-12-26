import type { NumerosResumoSemanal } from "../ia/cliente/ClienteIa";

// Cache em memória do texto que a IA escreveu para o resumo semanal.
//
// Por que existe: cada GET /relatorios/resumo-semanal chamaria a IA, que é paga e pode demorar
// até 10s, para descrever os mesmos números de uma semana que já acabou.
//
// Chave = semana + todos os números. Não há prazo de validade: se um número mudar (ex.: um
// aluno pagou e saiu dos inadimplentes), a chave muda e o texto é gerado de novo. Assim o
// texto guardado nunca fala de números diferentes dos que aparecem na tela.
//
// Limites (aceitos de propósito, ver docs/requisitos.md):
// - fica só na memória do processo: some quando a API reinicia (a próxima chamada gera de novo);
// - vale por instância: com duas cópias da API no ar, cada uma tem o seu cache e chama a IA
//   uma vez. Para compartilhar, seria preciso guardar no banco ou num Redis;
// - duas chamadas simultâneas, com o cache ainda vazio, chamam a IA duas vezes.

const MAXIMO_DE_TEXTOS = 20; // teto simples para a memória não crescer para sempre
const textos = new Map<string, string>();

// JSON.stringify serve de chave porque numerosDaSemana monta o objeto sempre na mesma ordem.
export function chaveDoResumo(primeiroDiaDaSemana: string, numeros: NumerosResumoSemanal) {
  return `${primeiroDiaDaSemana}|${JSON.stringify(numeros)}`;
}

export function textoGuardado(chave: string) {
  return textos.get(chave);
}

export function guardarTexto(chave: string, texto: string) {
  if (textos.size >= MAXIMO_DE_TEXTOS) {
    // O Map lembra a ordem de inserção: a primeira chave é a mais antiga.
    const maisAntiga = textos.keys().next().value;
    if (maisAntiga !== undefined) textos.delete(maisAntiga);
  }
  textos.set(chave, texto);
}

// Usado nos testes, para cada um começar com o cache vazio.
export function limparCacheDoResumo() {
  textos.clear();
}
