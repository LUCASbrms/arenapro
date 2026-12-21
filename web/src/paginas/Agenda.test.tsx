import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { API, erroDaApi, servidor } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";
import type { ReservaDaAgenda } from "../api/tipos";
import { MENSAGEM_HORARIO_TOMADO } from "../agenda/useReservar";

// Agora: segunda 21/12/2026, 12:00 em Brasília. A Quadra 1 tem aula às 18h (turma fictícia)
// e uma reserva das 19h às 20h. Instantes em UTC (Brasília + 3h).
const reserva19h: ReservaDaAgenda = {
  id: 10,
  quadraId: 1,
  inicio: "2026-12-21T22:00:00.000Z",
  fim: "2026-12-21T23:00:00.000Z",
  status: "CONFIRMADA",
};
const reserva20h: ReservaDaAgenda = { ...reserva19h, id: 11, inicio: "2026-12-21T23:00:00.000Z", fim: "2026-12-22T00:00:00.000Z" };

beforeEach(() => {
  congelarRelogio(SEGUNDA_MEIO_DIA);
  servidor.use(http.get(`${API}/reservas`, () => HttpResponse.json([reserva19h])));
});

describe("agenda", () => {
  it("mostra horários livres, ocupados, de aula e os que já passaram", async () => {
    renderizarApp("/agenda");

    expect(await screen.findByRole("button", { name: "20:00 – Livre" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "19:00 – Ocupado" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "18:00 – Aula" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "09:00 – Encerrado" })).toBeDisabled();
  });

  it("busca a agenda da quadra e do dia escolhidos (dia de Brasília)", async () => {
    const buscas: string[] = [];
    servidor.use(
      http.get(`${API}/reservas`, ({ request }) => {
        buscas.push(new URL(request.url).search);
        return HttpResponse.json([]);
      }),
    );
    const { usuario } = renderizarApp("/agenda");
    await screen.findByRole("button", { name: "20:00 – Livre" });

    await usuario.selectOptions(screen.getByLabelText("Quadra"), "2");
    await usuario.click(screen.getByRole("button", { name: /22\/12/ }));
    await screen.findByRole("button", { name: "07:00 – Livre" }); // terça: nada passou ainda

    expect(buscas).toEqual(["?quadraId=1&dia=2026-12-21", "?quadraId=2&dia=2026-12-21", "?quadraId=2&dia=2026-12-22"]);
  });

  it("reserva um horário livre (POST /reservas com o instante em UTC e origem MANUAL)", async () => {
    let corpo: unknown;
    servidor.use(
      http.post(`${API}/reservas`, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json(
          { ...reserva20h, status: "PENDENTE", valor: "100.00", origem: "MANUAL", expiraEm: "2026-12-21T15:30:00.000Z" },
          { status: 201 },
        );
      }),
    );
    const { usuario } = renderizarApp("/agenda");

    await usuario.click(await screen.findByRole("button", { name: "20:00 – Livre" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar reserva" }));

    const aviso = await screen.findByText(/Reserva feita/);
    expect(aviso).toHaveTextContent(/Pague R\$\s100,00 até 12:30/);
    expect(corpo).toEqual({ quadraId: 1, inicio: "2026-12-21T23:00:00.000Z", origem: "MANUAL" });
  });

  it("409 HORARIO_INDISPONIVEL: mensagem amigável e a agenda é recarregada", async () => {
    let buscasDaAgenda = 0;
    servidor.use(
      // Primeira busca: 20h livre. Depois do 409: alguém ficou com as 20h.
      http.get(`${API}/reservas`, () => {
        buscasDaAgenda++;
        return HttpResponse.json(buscasDaAgenda === 1 ? [reserva19h] : [reserva19h, reserva20h]);
      }),
      http.post(`${API}/reservas`, () => erroDaApi(409, "HORARIO_INDISPONIVEL", "Horário indisponível para esta quadra")),
    );
    const { usuario } = renderizarApp("/agenda");

    await usuario.click(await screen.findByRole("button", { name: "20:00 – Livre" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAGEM_HORARIO_TOMADO);
    expect(await screen.findByRole("button", { name: "20:00 – Ocupado" })).toBeDisabled();
    expect(buscasDaAgenda).toBe(2);
    expect(screen.queryByRole("button", { name: "Confirmar reserva" })).not.toBeInTheDocument();
  });

  it("outros erros mostram a mensagem da própria API", async () => {
    servidor.use(http.post(`${API}/reservas`, () => erroDaApi(422, "QUADRA_INATIVA", "Quadra inativa")));
    const { usuario } = renderizarApp("/agenda");

    await usuario.click(await screen.findByRole("button", { name: "20:00 – Livre" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Quadra inativa");
    const horarios = screen.getByRole("region", { name: "Horários" });
    expect(within(horarios).getByRole("button", { name: "20:00 – Livre" })).toBeEnabled();
  });
});
