import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReservaDoAdmin } from "../api/tipos";
import { API, adminFicticio, erroDaApi, logadoComo, servidor } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";

// Agenda do ADMIN na segunda, 21/12/2026, ao meio-dia de Brasília.

const terminou: ReservaDoAdmin = {
  id: 50,
  inicio: "2026-12-21T13:00:00.000Z", // 10h em Brasília
  fim: "2026-12-21T14:00:00.000Z",
  status: "CONFIRMADA",
  quadra: { id: 1, nome: "Quadra 1" },
  cliente: { id: 7, nome: "Cliente Ausente" },
  podeMarcarNoShow: true,
};
const futura: ReservaDoAdmin = {
  ...terminou,
  id: 51,
  inicio: "2026-12-21T22:00:00.000Z",
  fim: "2026-12-21T23:00:00.000Z",
  quadra: { id: 2, nome: "Quadra 2" },
  cliente: { id: 8, nome: "Cliente Futuro" },
  podeMarcarNoShow: false,
};

beforeEach(() => {
  congelarRelogio(SEGUNDA_MEIO_DIA);
  logadoComo(adminFicticio);
});

describe("agenda do dia", () => {
  it("mostra jogos (com o cliente) e aulas por quadra; no-show só onde a API permite", async () => {
    servidor.use(http.get(`${API}/reservas/agenda`, () => HttpResponse.json([terminou, futura])));
    renderizarApp("/agenda-do-dia");

    const quadra1 = within(await screen.findByRole("region", { name: "Quadra 1" }));
    expect(quadra1.getByText("Cliente Ausente")).toBeInTheDocument();
    expect(quadra1.getByText("10:00–11:00")).toBeInTheDocument();
    expect(quadra1.getByText("18:00–19:00 · Aula")).toBeInTheDocument(); // a turma de segunda
    expect(quadra1.getByRole("button", { name: "Marcar no-show" })).toBeInTheDocument();

    const quadra2 = within(screen.getByRole("region", { name: "Quadra 2" }));
    expect(quadra2.getByText("Cliente Futuro")).toBeInTheDocument();
    expect(quadra2.queryByRole("button", { name: "Marcar no-show" })).not.toBeInTheDocument();
  });

  it("marca o no-show só depois de confirmar", async () => {
    const marcadas: string[] = [];
    servidor.use(
      http.get(`${API}/reservas/agenda`, () =>
        HttpResponse.json([marcadas.length ? { ...terminou, status: "NO_SHOW", podeMarcarNoShow: false } : terminou]),
      ),
      http.patch(`${API}/reservas/:id/no-show`, ({ params }) => {
        marcadas.push(String(params.id));
        return HttpResponse.json({ ...terminou, status: "NO_SHOW" });
      }),
    );
    const { usuario } = renderizarApp("/agenda-do-dia");

    await usuario.click(await screen.findByRole("button", { name: "Marcar no-show" }));
    expect(screen.getByText(/Cliente Ausente não apareceu\?.*não dá para desfazer/)).toBeInTheDocument();
    expect(marcadas).toEqual([]); // o primeiro clique não grava nada

    await usuario.click(screen.getByRole("button", { name: "Sim, não compareceu" }));

    expect(await screen.findByText("Não compareceu")).toBeInTheDocument();
    expect(screen.getByText(/No-show marcado/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marcar no-show" })).not.toBeInTheDocument();
    expect(marcadas).toEqual(["50"]);
  });

  it("o prazo acabou entre abrir e clicar (409): mostra a mensagem da API e recarrega", async () => {
    let tentou = false;
    servidor.use(
      http.get(`${API}/reservas/agenda`, () =>
        HttpResponse.json([tentou ? { ...terminou, status: "REALIZADA", podeMarcarNoShow: false } : terminou]),
      ),
      http.patch(`${API}/reservas/:id/no-show`, () => {
        tentou = true;
        return erroDaApi(409, "PRAZO_NO_SHOW_ENCERRADO", "O prazo para marcar no-show acabou");
      }),
    );
    const { usuario } = renderizarApp("/agenda-do-dia");

    await usuario.click(await screen.findByRole("button", { name: "Marcar no-show" }));
    await usuario.click(screen.getByRole("button", { name: "Sim, não compareceu" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("O prazo para marcar no-show acabou");
    expect(await screen.findByText("Realizada")).toBeInTheDocument();
  });

  it("'Dia anterior' busca a agenda de ontem", async () => {
    const dias: (string | null)[] = [];
    servidor.use(
      http.get(`${API}/reservas/agenda`, ({ request }) => {
        dias.push(new URL(request.url).searchParams.get("dia"));
        return HttpResponse.json([]);
      }),
    );
    const { usuario } = renderizarApp("/agenda-do-dia");
    expect(await screen.findByRole("heading", { name: "seg., 21/12 (hoje)" })).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: /Dia anterior/ }));

    expect(await screen.findByRole("heading", { name: "dom., 20/12" })).toBeInTheDocument();
    expect(await screen.findAllByText("Nada marcado neste dia.")).toHaveLength(2);
    expect(dias).toEqual(["2026-12-21", "2026-12-20"]);
  });
});
