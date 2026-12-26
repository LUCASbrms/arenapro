import { ErroApi, comMaiuscula, mensagemDoErro } from "../api/cliente";

// Validação dos formulários no navegador, só para avisar mais cedo e no lugar certo (embaixo
// do campo). Quem decide é sempre a API, que valida tudo de novo com Zod.
// Cada função devolve a mensagem de erro, ou undefined se o valor está bom.

// O type="email" do navegador aceita "semplano@com" (sem ponto no domínio), que a API recusa.
// Regra simples de propósito: algo@algo.algo, sem espaços. O resto fica com a API.
const FORMATO_EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function erroDoEmail(email: string) {
  const texto = email.trim();
  if (!texto) return "Informe o e-mail.";
  if (!FORMATO_EMAIL.test(texto)) return "E-mail inválido. Confira se está completo, como nome@exemplo.com.";
  return undefined;
}

export function erroDoNome(nome: string) {
  return nome.trim().length < 2 ? "O nome precisa ter pelo menos 2 letras." : undefined;
}

export function erroDaSenhaNova(senha: string) {
  return senha.length < 8 ? "A senha precisa ter pelo menos 8 caracteres." : undefined;
}

export type ErrosPorCampo = Record<string, string | undefined>;

export function temErro(erros: ErrosPorCampo) {
  return Object.values(erros).some(Boolean);
}

// Divide um erro da API entre os campos do formulário e o aviso geral:
// - detalhes de validação de um campo que existe na tela -> mensagem embaixo dele;
// - o resto (401, 409, sem conexão, campo que não está na tela) -> aviso geral.
export function separarErros(erro: unknown, camposDaTela: string[]): { porCampo: ErrosPorCampo; geral: string | null } {
  if (!erro) return { porCampo: {}, geral: null };
  const detalhes = erro instanceof ErroApi ? erro.detalhes : [];
  if (detalhes.length === 0) return { porCampo: {}, geral: mensagemDoErro(erro) };

  const porCampo: ErrosPorCampo = {};
  const resto: string[] = [];
  for (const { campo, mensagem } of detalhes) {
    if (!camposDaTela.includes(campo)) resto.push(comMaiuscula(mensagem));
    else porCampo[campo] ??= comMaiuscula(mensagem); // fica a primeira mensagem de cada campo
  }
  return { porCampo, geral: resto.length > 0 ? resto.join(". ") : null };
}
