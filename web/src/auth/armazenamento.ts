// Onde o token JWT fica guardado no navegador: localStorage.
// Decisão consciente (ver docs/requisitos.md): é simples e não sofre CSRF (o token só vai
// na requisição quando o nosso código o coloca no header), mas fica legível para qualquer
// script da página, então um XSS poderia roubá-lo. Por isso o React escapa todo texto
// e o app não usa dangerouslySetInnerHTML.
// Só este arquivo toca no localStorage: trocar por cookie httpOnly no futuro mexe aqui.

const CHAVE = "arenapro.token";

export function lerToken(): string | null {
  return localStorage.getItem(CHAVE);
}

export function salvarToken(token: string) {
  localStorage.setItem(CHAVE, token);
}

export function apagarToken() {
  localStorage.removeItem(CHAVE);
}
