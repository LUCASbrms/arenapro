import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { ESPERA_ATE_AVISAR_EM_MS } from "../componentes/AvisoDeEspera";
import { adminFicticio, alunoFicticio, API, erroDaApi, professorFicticio, servidor } from "../testes/servidor";
import { renderizarApp } from "../testes/renderizar";
import { lerToken } from "../auth/armazenamento";

// Login de demonstração (VITE_LOGIN_DEMO) e aviso de servidor acordando.

afterEach(() => vi.unstubAllEnvs());

describe("VITE_LOGIN_DEMO desligado (padrão)", () => {
  it.each([undefined, "", "false"])("valor %s: formulário e link de cadastro, sem botões de demo", (valor) => {
    vi.stubEnv("VITE_LOGIN_DEMO", valor);
    renderizarApp("/login", { logado: false });

    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cadastre-se" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /demo/ })).not.toBeInTheDocument();
  });
});

describe("VITE_LOGIN_DEMO ligado", () => {
  beforeEach(() => vi.stubEnv("VITE_LOGIN_DEMO", "true"));

  it("mostra só os três botões e o aviso: sem formulário e sem link de cadastro", () => {
    renderizarApp("/login", { logado: false });

    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Entrar como aluno demo",
      "Entrar como professor demo",
      "Entrar como dono demo",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(/dados fictícios.*qualquer visitante pode alterar/);
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it.each([
    ["aluno", "aluno@arenapro.dev", alunoFicticio, "Agenda"],
    ["professor", "professor@arenapro.dev", professorFicticio, "Minhas turmas"],
    ["dono", "admin@arenapro.dev", adminFicticio, "Painel"],
  ])("entrar como %s demo: usa a conta %s e abre a tela do papel", async (papel, email, conta, titulo) => {
    let corpo: unknown;
    servidor.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json({ token: "token-demo", usuario: conta });
      }),
    );
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.click(screen.getByRole("button", { name: `Entrar como ${papel} demo` }));

    expect(await screen.findByRole("heading", { level: 1, name: titulo })).toBeInTheDocument();
    expect(corpo).toEqual({ email, senha: "senha123" });
    expect(lerToken()).toBe("token-demo");
  });

  it("a API recusa (ex.: seed não rodado): mostra a mensagem e deixa tentar de novo", async () => {
    servidor.use(http.post(`${API}/auth/login`, () => erroDaApi(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos")));
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.click(screen.getByRole("button", { name: "Entrar como dono demo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("E-mail ou senha inválidos");
    expect(screen.getByRole("button", { name: "Entrar como dono demo" })).toBeEnabled();
  });

  it("cadastro aberto pelo endereço: mostra a mensagem do 403 da API", async () => {
    const mensagem = "O cadastro está desativado nesta demonstração.";
    servidor.use(http.post(`${API}/auth/cadastro`, () => erroDaApi(403, "CADASTRO_DESATIVADO_NA_DEMO", mensagem)));
    const { usuario } = renderizarApp("/cadastro", { logado: false });

    await usuario.type(screen.getByLabelText("Nome"), "Aluna Fictícia");
    await usuario.type(screen.getByLabelText("E-mail"), "aluna@teste.dev");
    await usuario.type(screen.getByLabelText(/Senha/), "senha-ficticia");
    await usuario.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(mensagem);
    expect(lerToken()).toBeNull();
  });
});

describe("servidor acordando", () => {
  it("avisa só depois de 5 segundos de espera", async () => {
    servidor.use(
      http.post(`${API}/auth/login`, async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    vi.stubEnv("VITE_LOGIN_DEMO", "true");
    const { usuario } = renderizarApp("/login", { logado: false });
    // Guarda os timers criados a partir daqui para disparar o de 5s sem esperar de verdade.
    const espiao = vi.spyOn(globalThis, "setTimeout");

    await usuario.click(screen.getByRole("button", { name: "Entrar como aluno demo" }));

    expect(screen.getByRole("button", { name: "Entrando…" })).toBeDisabled();
    expect(screen.queryByText(/estar acordando/)).not.toBeInTheDocument();
    const timer = espiao.mock.calls.find(([, ms]) => ms === ESPERA_ATE_AVISAR_EM_MS);
    espiao.mockRestore();
    act(() => (timer![0] as () => void)());
    expect(screen.getByText(/estar acordando/)).toBeInTheDocument();
  });
});
