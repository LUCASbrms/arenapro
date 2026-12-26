// Login de demonstração: contas fictícias criadas pelo seed da API (api/prisma/seed.ts).
// A senha está aqui de propósito: ela já é pública (README e seed) e estas contas existem para
// qualquer visitante usar. Nenhuma conta real pode entrar nesta lista: tudo o que está no front
// pode ser lido por quem abre o site.

export const CONTAS_DEMO = [
  { rotulo: "Entrar como aluno demo", email: "aluno@arenapro.dev", senha: "senha123" },
  { rotulo: "Entrar como professor demo", email: "professor@arenapro.dev", senha: "senha123" },
  { rotulo: "Entrar como dono demo", email: "admin@arenapro.dev", senha: "senha123" },
];

// Desligado por padrão: só o texto exato "true" liga. O Vite grava o valor no build, então
// mudar a variável na Vercel exige um novo deploy.
// Isto só muda a tela. Quem bloqueia o cadastro na demo é a API (MODO_DEMO).
export function loginDemoLigado() {
  return import.meta.env.VITE_LOGIN_DEMO === "true";
}
