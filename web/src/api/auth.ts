import { requisicao } from "./cliente";
import type { Usuario } from "./tipos";

// Rotas de autenticação. Login e cadastro são públicas (autenticada: false):
// não mandam token e um 401 nelas é "e-mail ou senha inválidos", não "sessão expirada".

export function login(email: string, senha: string) {
  return requisicao<{ token: string; usuario: Usuario }>("/auth/login", {
    metodo: "POST",
    corpo: { email, senha },
    autenticada: false,
  });
}

// A API sempre cria ALUNO e devolve só o usuário (sem token): quem chama faz o login depois.
export function cadastrar(dados: { nome: string; email: string; senha: string }) {
  return requisicao<Usuario>("/auth/cadastro", { metodo: "POST", corpo: dados, autenticada: false });
}

export function buscarEu() {
  return requisicao<Usuario>("/auth/me");
}
