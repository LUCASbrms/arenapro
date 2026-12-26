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

  it("e-mail sem ponto no domínio (semplano@com): avisa embaixo do campo e NÃO chama a API", async () => {
    let chamadas = 0;
    servidor.use(
      http.post(`${API}/auth/login`, () => {
        chamadas++;
        return HttpResponse.json({ token: "x", usuario: alunoFicticio });
      }),
    );
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.type(screen.getByLabelText("E-mail"), "semplano@com");
    await usuario.type(screen.getByLabelText("Senha"), "senha-ficticia");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));

    const campo = screen.getByLabelText("E-mail");
    expect(campo).toBeInvalid();
    expect(campo).toHaveAccessibleDescription(/E-mail inválido/); // ligado ao campo, não solto na tela
    expect(chamadas).toBe(0);

    // Corrigiu: o erro some e o login segue.
    await usuario.type(campo, ".br");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Agenda" })).toBeInTheDocument();
    expect(chamadas).toBe(1);
  });

  it("a API devolve detalhes de validação: mostra a mensagem do campo, não 'Dados inválidos'", async () => {
    servidor.use(
      http.post(`${API}/auth/login`, () => erroDaApi(400, "VALIDACAO", "Dados inválidos", [{ campo: "email", mensagem: "email inválido" }])),
    );
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.type(screen.getByLabelText("E-mail"), "aluna..x@teste.dev"); // passa aqui, a API recusa
    await usuario.type(screen.getByLabelText("Senha"), "senha-ficticia");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByText("Email inválido")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveAccessibleDescription("Email inválido");
    expect(screen.queryByText("Dados inválidos")).not.toBeInTheDocument();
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
});

describe("cadastro", () => {
  it("campos inválidos: uma mensagem embaixo de cada um, sem chamar a API", async () => {
    // Sem handler para POST /auth/cadastro: se a tela chamasse a API, o teste falharia.
    const { usuario } = renderizarApp("/cadastro", { logado: false });

    await usuario.type(screen.getByLabelText("Nome"), "A");
    await usuario.type(screen.getByLabelText("E-mail"), "semplano@com");
    await usuario.type(screen.getByLabelText(/Senha/), "curta");
    await usuario.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(screen.getByLabelText("Nome")).toHaveAccessibleDescription(/pelo menos 2 letras/);
    expect(screen.getByLabelText("E-mail")).toHaveAccessibleDescription(/E-mail inválido/);
    expect(screen.getByLabelText(/Senha/)).toHaveAccessibleDescription(/pelo menos 8 caracteres/);
  });

  it("detalhes da API vão para o campo; e-mail já usado (409) vai para o aviso geral", async () => {
    servidor.use(
      http.post(
        `${API}/auth/cadastro`,
        () => erroDaApi(400, "VALIDACAO", "Dados inválidos", [{ campo: "senha", mensagem: "senha muito longa" }]),
        { once: true },
      ),
      http.post(`${API}/auth/cadastro`, () => erroDaApi(409, "EMAIL_EM_USO", "Já existe uma conta com este e-mail")),
    );
    const { usuario } = renderizarApp("/cadastro", { logado: false });
    await usuario.type(screen.getByLabelText("Nome"), "Aluna Fictícia");
    await usuario.type(screen.getByLabelText("E-mail"), "aluna@teste.dev");
    await usuario.type(screen.getByLabelText(/Senha/), "senha-ficticia");

    await usuario.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(await screen.findByText("Senha muito longa")).toBeInTheDocument();
    expect(screen.queryByText("Dados inválidos")).not.toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(await screen.findByText("Já existe uma conta com este e-mail")).toBeInTheDocument();
    expect(screen.queryByText("Senha muito longa")).not.toBeInTheDocument();
  });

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
