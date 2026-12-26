import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { API, adminFicticio, erroDaApi, logadoComo, resumoFicticio, servidor } from "../testes/servidor";
import { renderizarApp } from "../testes/renderizar";

// Painel do dono: números em cards, texto com o selo (IA ou automático) e os dois relatórios.

const ROTA_RESUMO = `${API}/relatorios/resumo-semanal`;

beforeEach(() => logadoComo(adminFicticio));

describe("resumo da semana", () => {
  it("com IA: mostra os números, o texto e o selo 'Escrito pela IA'", async () => {
    renderizarApp("/painel");

    const resumo = within(await screen.findByRole("region", { name: "Resumo da semana" }));
    expect(await resumo.findByText("Escrito pela IA")).toBeInTheDocument();
    expect(resumo.queryByText("Texto automático")).not.toBeInTheDocument();
    expect(resumo.getByText("Semana movimentada, com dois no-shows.")).toBeInTheDocument();
    expect(resumo.getByText("32")).toBeInTheDocument();
    expect(resumo.getByText("9,8%")).toBeInTheDocument();
    expect(resumo.getByText(/^R\$\s3\.170,00$/)).toBeInTheDocument();
    expect(resumo.getByText("seg., 14/12 a dom., 20/12")).toBeInTheDocument();
  });

  it("sem IA: os mesmos números, com o selo 'Texto automático'", async () => {
    servidor.use(http.get(ROTA_RESUMO, () => HttpResponse.json({ ...resumoFicticio, texto: "Texto do modelo.", geradoPorIa: false })));
    renderizarApp("/painel");

    expect(await screen.findByText("Texto automático")).toBeInTheDocument();
    expect(screen.queryByText("Escrito pela IA")).not.toBeInTheDocument();
    expect(screen.getByText("Texto do modelo.")).toBeInTheDocument();
    expect(screen.getByText("9,8%")).toBeInTheDocument();
  });

  it("não busca de novo ao voltar para a tela (30 min de cache); 'Atualizar' busca", async () => {
    let chamadas = 0;
    servidor.use(
      http.get(ROTA_RESUMO, () => {
        chamadas++;
        return HttpResponse.json(resumoFicticio);
      }),
    );
    const { usuario } = renderizarApp("/painel");
    await screen.findByText("Escrito pela IA");

    await usuario.click(screen.getAllByRole("link", { name: "Quadras" })[0]);
    await screen.findByRole("heading", { name: "Quadras" });
    await usuario.click(screen.getAllByRole("link", { name: "Painel" })[0]);
    expect(await screen.findByText("Escrito pela IA")).toBeInTheDocument();
    expect(chamadas).toBe(1);

    await usuario.click(screen.getByRole("button", { name: "Atualizar" }));
    expect(await screen.findByRole("button", { name: "Atualizar" })).toBeEnabled();
    expect(chamadas).toBe(2);
  });
});

describe("relatórios", () => {
  it("mostra inadimplentes e no-shows, mesmo com o resumo fora do ar", async () => {
    servidor.use(
      http.get(ROTA_RESUMO, () => erroDaApi(500, "ERRO_INTERNO", "Erro interno do servidor")),
      http.get(`${API}/relatorios/inadimplentes`, () =>
        HttpResponse.json([
          {
            cliente: { id: 5, nome: "Aluna Devedora", email: "devedora@teste.dev" },
            assinaturaId: 9,
            plano: { codigo: "MENSAL_2X", nome: "Mensal 2x por semana" },
            mesesEmAberto: 2,
            valorEmAberto: "400.00",
            vencidoDesde: "2026-12-10T15:00:00.000Z",
          },
        ]),
      ),
      http.get(`${API}/relatorios/no-shows`, () =>
        HttpResponse.json([
          { cliente: { id: 6, nome: "Cliente Faltoso", email: "faltoso@teste.dev" }, quantidade: 3, ultimoNoShow: "2026-12-18T22:00:00.000Z" },
        ]),
      ),
    );
    renderizarApp("/painel");

    const inadimplentes = within(await screen.findByRole("region", { name: "Inadimplentes" }));
    expect(await inadimplentes.findByText("Aluna Devedora")).toBeInTheDocument();
    expect(inadimplentes.getByText("2 meses")).toBeInTheDocument();
    expect(inadimplentes.getByText(/400,00/)).toBeInTheDocument();
    const noShows = within(screen.getByRole("region", { name: "Clientes com no-show" }));
    expect(await noShows.findByText("Cliente Faltoso")).toBeInTheDocument();
    expect(noShows.getByText("Último: sex., 18/12")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Erro interno do servidor");
  });

  it("listas vazias têm uma mensagem", async () => {
    renderizarApp("/painel");

    expect(await screen.findByText("Ninguém devendo.")).toBeInTheDocument();
    expect(await screen.findByText("Nenhum no-show registrado.")).toBeInTheDocument();
  });
});
