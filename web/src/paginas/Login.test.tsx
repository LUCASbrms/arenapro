import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { API, alunoFicticio, erroDaApi, servidor } from "../testes/servidor";
import { renderizarApp } from "../testes/renderizar";
import { lerToken } from "../auth/armazenamento";

describe("login", () => {
  it("entra com e-mail e senha, guarda o token e abre a agenda", async () => {
    let corpo: unknown;
    servidor.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json({ token: "token-novo", usuario: alunoFicticio });
      }),
    );
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.type(screen.getByLabelText("E-mail"), "aluna@teste.dev");
    await usuario.type(screen.getByLabelText("Senha"), "senha-ficticia");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("heading", { name: "Agenda" })).toBeInTheDocument();
    expect(corpo).toEqual({ email: "aluna@teste.dev", senha: "senha-ficticia" });
    expect(lerToken()).toBe("token-novo");
  });

  it("senha errada (401): mostra a mensagem da API, NUNCA 'sessão expirada'", async () => {
    servidor.use(http.post(`${API}/auth/login`, () => erroDaApi(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos")));
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.type(screen.getByLabelText("E-mail"), "aluna@teste.dev");
    await usuario.type(screen.getByLabelText("Senha"), "senha-errada");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("E-mail ou senha inválidos");
    expect(screen.queryByText(/sessão expirou/i)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Entrar" })).toBeInTheDocument();
    // O que o aluno digitou continua lá para corrigir.
    expect(screen.getByLabelText("E-mail")).toHaveValue("aluna@teste.dev");
  });

  it("sem login, uma tela protegida manda para o login", async () => {
    renderizarApp("/minhas-reservas", { logado: false });

    expect(await screen.findByRole("heading", { name: "Entrar" })).toBeInTheDocument();
  });

  it("token vencido (401 numa rota autenticada): volta ao login com 'sessão expirou' e apaga o token", async () => {
    servidor.use(http.get(`${API}/auth/me`, () => erroDaApi(401, "NAO_AUTENTICADO", "Token inválido ou expirado")));
    renderizarApp("/agenda");

    expect(await screen.findByRole("heading", { name: "Entrar" })).toBeInTheDocument();
    expect(screen.getByText(/Sua sessão expirou/)).toBeInTheDocument();
    expect(lerToken()).toBeNull();
  });

  it("sair apaga o token e volta ao login", async () => {
    const { usuario } = renderizarApp("/agenda");

    await usuario.click(await screen.findByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("heading", { name: "Entrar" })).toBeInTheDocument();
    expect(screen.queryByText(/sessão expirou/i)).not.toBeInTheDocument();
    expect(lerToken()).toBeNull();
  });

  it("quem não é ALUNO entra, mas vê que o app é só para alunos por enquanto", async () => {
    servidor.use(http.get(`${API}/auth/me`, () => HttpResponse.json({ ...alunoFicticio, papel: "PROFESSOR" })));
    renderizarApp("/agenda");

    expect(await screen.findByText(/disponível só para alunos/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Agenda" })).not.toBeInTheDocument();
  });
});

describe("cadastro", () => {
  it("cria a conta e já entra", async () => {
    servidor.use(
      http.post(`${API}/auth/cadastro`, () => HttpResponse.json(alunoFicticio, { status: 201 })),
      http.post(`${API}/auth/login`, () => HttpResponse.json({ token: "token-novo", usuario: alunoFicticio })),
    );
    const { usuario } = renderizarApp("/cadastro", { logado: false });

    await usuario.type(screen.getByLabelText("Nome"), "Aluna Fictícia");
    await usuario.type(screen.getByLabelText("E-mail"), "aluna@teste.dev");
    await usuario.type(screen.getByLabelText(/Senha/), "senha-ficticia");
    await usuario.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(await screen.findByRole("heading", { name: "Agenda" })).toBeInTheDocument();
    expect(lerToken()).toBe("token-novo");
  });
});
