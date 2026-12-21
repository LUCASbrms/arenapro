import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { API, erroDaApi, servidor } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";
import type { Reserva } from "../api/tipos";

// Agora: segunda 21/12/2026, 12:00 em Brasília.
const pendente: Reserva = {
  id: 1,
  quadraId: 1,
  quadra: { id: 1, nome: "Quadra 1" },
  inicio: "2026-12-22T22:00:00.000Z", // terça 19h
  fim: "2026-12-22T23:00:00.000Z",
  status: "PENDENTE",
  valor: "100.00",
  origem: "MANUAL",
  expiraEm: "2026-12-21T15:20:00.000Z", // 12:20
};
const confirmada: Reserva = {
  ...pendente,
  id: 2,
  quadra: { id: 2, nome: "Quadra 2" },
  quadraId: 2,
  status: "CONFIRMADA",
  origem: "IA",
  expiraEm: null,
};

beforeEach(() => congelarRelogio(SEGUNDA_MEIO_DIA));

function cartao(nome: RegExp) {
  return screen.findByRole("article", { name: nome });
}

describe("minhas reservas", () => {
  it("paga uma reserva pendente (POST /pagamentos)", async () => {
    let corpo: unknown;
    servidor.use(
      http.get(`${API}/reservas/minhas`, () => HttpResponse.json([pendente])),
      http.post(`${API}/pagamentos`, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json({ id: 1, reservaId: 1, status: "PAGO", valor: "100.00" }, { status: 201 });
      }),
    );
    const { usuario } = renderizarApp("/minhas-reservas");

    const quadra1 = await cartao(/Quadra 1/);
    expect(within(quadra1).getByText(/Pague até 12:20/)).toBeInTheDocument();
    await usuario.click(within(quadra1).getByRole("button", { name: /Pagar R\$\s100,00/ }));

    expect(await within(quadra1).findByText(/Pagamento aprovado/)).toBeInTheDocument();
    expect(corpo).toEqual({ reservaId: 1 });
  });

  it("pagamento recusado (402): mostra a mensagem da API", async () => {
    servidor.use(
      http.get(`${API}/reservas/minhas`, () => HttpResponse.json([pendente])),
      http.post(`${API}/pagamentos`, () => erroDaApi(402, "PAGAMENTO_RECUSADO", "Pagamento recusado pelo gateway")),
    );
    const { usuario } = renderizarApp("/minhas-reservas");

    await usuario.click(within(await cartao(/Quadra 1/)).getByRole("button", { name: /Pagar/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Pagamento recusado pelo gateway");
  });

  it("cancela uma reserva paga e mostra o reembolso que a API devolveu", async () => {
    servidor.use(
      http.get(`${API}/reservas/minhas`, () => HttpResponse.json([confirmada])),
      http.patch(`${API}/reservas/2/cancelar`, () =>
        HttpResponse.json({ ...confirmada, status: "CANCELADA", reembolso: { percentual: 50, valor: "50.00" } }),
      ),
    );
    const { usuario } = renderizarApp("/minhas-reservas");

    const quadra2 = await cartao(/Quadra 2/);
    expect(within(quadra2).getByText(/pedida com IA/)).toBeInTheDocument();
    await usuario.click(within(quadra2).getByRole("button", { name: "Cancelar" }));
    expect(within(quadra2).getByText(/50% entre 2h e 24h/)).toBeInTheDocument();
    await usuario.click(within(quadra2).getByRole("button", { name: "Sim, cancelar" }));

    expect(await within(quadra2).findByText(/Reembolso de R\$\s50,00 \(50% do valor pago\)/)).toBeInTheDocument();
  });

  it("cancelar com menos de 2h: avisa que não há reembolso", async () => {
    servidor.use(
      http.get(`${API}/reservas/minhas`, () => HttpResponse.json([confirmada])),
      http.patch(`${API}/reservas/2/cancelar`, () =>
        HttpResponse.json({ ...confirmada, status: "CANCELADA", reembolso: { percentual: 0, valor: "0.00" } }),
      ),
    );
    const { usuario } = renderizarApp("/minhas-reservas");

    const quadra2 = await cartao(/Quadra 2/);
    await usuario.click(within(quadra2).getByRole("button", { name: "Cancelar" }));
    await usuario.click(within(quadra2).getByRole("button", { name: "Sim, cancelar" }));

    expect(await within(quadra2).findByText(/sem reembolso/)).toBeInTheDocument();
  });

  it("pendente com o prazo vencido aparece como expirada, sem pagar nem cancelar", async () => {
    servidor.use(
      http.get(`${API}/reservas/minhas`, () => HttpResponse.json([{ ...pendente, expiraEm: "2026-12-21T14:00:00.000Z" }])),
    );
    renderizarApp("/minhas-reservas");

    const quadra1 = await cartao(/Quadra 1/);
    expect(within(quadra1).getByText("Expirada")).toBeInTheDocument();
    expect(within(quadra1).queryByRole("button")).not.toBeInTheDocument();
  });
});
