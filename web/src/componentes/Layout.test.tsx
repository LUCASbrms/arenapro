import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { API, adminFicticio, logadoComo, professorFicticio, servidor } from "../testes/servidor";
import { renderizarApp } from "../testes/renderizar";

// Menu e rotas por papel. Lembrete: isto só esconde botões; quem garante a permissão é a
// API (os testes de permissão de verdade estão em api/tests/).

// O menu aparece duas vezes (cabeçalho no computador, barra de baixo no celular): basta um.
async function linksDoMenu() {
  const [menu] = await screen.findAllByRole("navigation", { name: "Principal" });
  return within(menu)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

describe("menu por papel", () => {
  it("ALUNO vê Agenda, Reservas, Aulas e Plano", async () => {
    renderizarApp("/agenda");

    expect(await linksDoMenu()).toEqual(["Agenda", "Reservas", "Aulas", "Plano"]);
    // A IA saiu do menu e virou um atalho no topo da agenda.
    expect(screen.getByRole("link", { name: /Peça com IA/ })).toHaveAttribute("href", "/reservar-ia");
  });

  it("PROFESSOR vê só Minhas turmas, e '/' leva para lá", async () => {
    logadoComo(professorFicticio);
    renderizarApp("/");

    expect(await screen.findByRole("heading", { name: "Minhas turmas" })).toBeInTheDocument();
    expect(await linksDoMenu()).toEqual(["Minhas turmas"]);
  });

  it("PROFESSOR que abre uma tela de aluno vai para Minhas turmas", async () => {
    logadoComo(professorFicticio);
    renderizarApp("/plano");

    expect(await screen.findByRole("heading", { name: "Minhas turmas" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /plano/i })).not.toBeInTheDocument();
  });

  it("ALUNO que abre a chamada vai para a agenda", async () => {
    renderizarApp("/minhas-turmas/1/2026-12-21");

    expect(await screen.findByRole("heading", { name: "Agenda" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Chamada" })).not.toBeInTheDocument();
  });

  it("ADMIN vê Painel, Agenda, Quadras e Turmas, e '/' leva para o painel", async () => {
    logadoComo(adminFicticio);
    renderizarApp("/");

    expect(await screen.findByRole("heading", { name: "Painel" })).toBeInTheDocument();
    expect(await linksDoMenu()).toEqual(["Painel", "Agenda", "Quadras", "Turmas"]);
  });

  it("ADMIN que abre uma tela de aluno vai para o painel", async () => {
    logadoComo(adminFicticio);
    renderizarApp("/agenda");

    expect(await screen.findByRole("heading", { name: "Painel" })).toBeInTheDocument();
  });

  it.each(["/painel", "/agenda-do-dia", "/quadras", "/turmas"])("ALUNO que abre %s (tela do ADMIN) vai para a agenda dele", async (rota) => {
    renderizarApp(rota);

    expect(await screen.findByRole("heading", { name: "Agenda" })).toBeInTheDocument();
  });

  it("o login de um professor cai direto em Minhas turmas", async () => {
    servidor.use(
      http.post(`${API}/auth/login`, () => HttpResponse.json({ token: "token-professor", usuario: professorFicticio })),
    );
    const { usuario } = renderizarApp("/login", { logado: false });

    await usuario.type(await screen.findByLabelText("E-mail"), "professor@teste.dev");
    await usuario.type(screen.getByLabelText("Senha"), "senha-ficticia");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("heading", { name: "Minhas turmas" })).toBeInTheDocument();
  });
});
