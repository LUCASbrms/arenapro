import { beforeEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { API, erroDaApi, servidor } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";
import type { PropostaIa } from "../api/tipos";
import { MENSAGEM_HORARIO_TOMADO } from "../agenda/useReservar";

// Agora: segunda 21/12/2026, 12:00 em Brasília. Pedido fictício para terça 19h na Quadra 2.
const PEDIDO = "amanhã às 19h na quadra 2";
const proposta: PropostaIa = {
  quadra: { id: 2, nome: "Quadra 2" },
  inicio: "2026-12-22T22:00:00.000Z",
  fim: "2026-12-22T23:00:00.000Z",
  disponivel: true,
  reserva: { quadraId: 2, inicio: "2026-12-22T22:00:00.000Z", origem: "IA" },
};
const reservaCriada = {
  id: 20,
  quadraId: 2,
  inicio: proposta.inicio,
  fim: proposta.fim,
  status: "PENDENTE",
  valor: "100.00",
  origem: "IA",
  expiraEm: "2026-12-21T15:30:00.000Z",
};

beforeEach(() => congelarRelogio(SEGUNDA_MEIO_DIA));

async function pedir(usuario: ReturnType<typeof renderizarApp>["usuario"]) {
  await usuario.type(await screen.findByLabelText("Seu pedido"), PEDIDO);
  await usuario.click(screen.getByRole("button", { name: "Ver proposta" }));
}

describe("reservar com IA", () => {
  it("mostra a proposta e, ao confirmar, cria a reserva com origem IA", async () => {
    let textoEnviado: unknown;
    let corpoDaReserva: unknown;
    servidor.use(
      http.post(`${API}/ia/reservas/interpretar`, async ({ request }) => {
        textoEnviado = await request.json();
        return HttpResponse.json(proposta);
      }),
      http.post(`${API}/reservas`, async ({ request }) => {
        corpoDaReserva = await request.json();
        return HttpResponse.json(reservaCriada, { status: 201 });
      }),
    );
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);
    const cartao = await screen.findByRole("region", { name: "Proposta" });
    expect(cartao).toHaveTextContent(/Quadra 2 · .*22\/12 às 19:00–20:00/);

    await usuario.click(screen.getByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByText(/Reserva feita/)).toBeInTheDocument();
    expect(textoEnviado).toEqual({ texto: PEDIDO });
    expect(corpoDaReserva).toEqual({ quadraId: 2, inicio: "2026-12-22T22:00:00.000Z", origem: "IA" });
  });

  it("503 IA_INDISPONIVEL: abre o formulário manual sem mensagem de erro e mantém o texto", async () => {
    servidor.use(http.post(`${API}/ia/reservas/interpretar`, () => erroDaApi(503, "IA_INDISPONIVEL", "Serviço de IA indisponível")));
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);

    expect(await screen.findByText(/sugestão automática não está disponível agora/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(); // nada de caixa vermelha
    expect(screen.queryByText("Serviço de IA indisponível")).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Quadra")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "20:00 – Livre" })).toBeEnabled();
    expect(screen.getByLabelText("Seu pedido")).toHaveValue(PEDIDO);
  });

  it("503 e depois reserva no formulário manual (origem MANUAL)", async () => {
    let corpo: unknown;
    servidor.use(
      http.post(`${API}/ia/reservas/interpretar`, () => erroDaApi(503, "IA_INDISPONIVEL", "Serviço de IA indisponível")),
      http.post(`${API}/reservas`, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json({ ...reservaCriada, origem: "MANUAL" }, { status: 201 });
      }),
    );
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);
    await usuario.click(await screen.findByRole("button", { name: "20:00 – Livre" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByText(/Reserva feita/)).toBeInTheDocument();
    expect(corpo).toEqual({ quadraId: 1, inicio: "2026-12-21T23:00:00.000Z", origem: "MANUAL" });
  });

  it("409 no formulário manual (plano B): mensagem amigável e agenda recarregada", async () => {
    let buscasDaAgenda = 0;
    servidor.use(
      http.post(`${API}/ia/reservas/interpretar`, () => erroDaApi(503, "IA_INDISPONIVEL", "Serviço de IA indisponível")),
      http.get(`${API}/reservas`, () => {
        buscasDaAgenda++;
        return HttpResponse.json(
          buscasDaAgenda === 1
            ? []
            : [{ id: 30, quadraId: 1, inicio: "2026-12-21T23:00:00.000Z", fim: "2026-12-22T00:00:00.000Z", status: "PENDENTE" }],
        );
      }),
      http.post(`${API}/reservas`, () => erroDaApi(409, "HORARIO_INDISPONIVEL", "Horário indisponível para esta quadra")),
    );
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);
    await usuario.click(await screen.findByRole("button", { name: "20:00 – Livre" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAGEM_HORARIO_TOMADO);
    expect(await screen.findByRole("button", { name: "20:00 – Ocupado" })).toBeDisabled();
  });

  it("409 ao confirmar a proposta da IA: mensagem amigável e a proposta velha some", async () => {
    servidor.use(
      http.post(`${API}/ia/reservas/interpretar`, () => HttpResponse.json(proposta)),
      http.post(`${API}/reservas`, () => erroDaApi(409, "HORARIO_INDISPONIVEL", "Horário indisponível para esta quadra")),
    );
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);
    await usuario.click(await screen.findByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(MENSAGEM_HORARIO_TOMADO);
    expect(screen.queryByRole("region", { name: "Proposta" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Seu pedido")).toHaveValue(PEDIDO);
  });

  it("422: mostra a mensagem da API e mantém o texto para corrigir", async () => {
    servidor.use(
      http.post(`${API}/ia/reservas/interpretar`, () =>
        erroDaApi(422, "HORA_NAO_CHEIA", "As reservas começam em hora cheia (ex.: 19:00)"),
      ),
    );
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);

    expect(await screen.findByRole("alert")).toHaveTextContent("As reservas começam em hora cheia (ex.: 19:00)");
    expect(screen.getByLabelText("Seu pedido")).toHaveValue(PEDIDO);
    expect(screen.queryByRole("region", { name: "Reserva manual" })).not.toBeInTheDocument();
  });

  it("horário ocupado: mostra a proposta sem botão de confirmar", async () => {
    servidor.use(
      http.post(`${API}/ia/reservas/interpretar`, () => HttpResponse.json({ ...proposta, disponivel: false, reserva: null })),
    );
    const { usuario } = renderizarApp("/reservar-ia");

    await pedir(usuario);

    expect(await screen.findByText(/Esse horário já está ocupado/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar reserva" })).not.toBeInTheDocument();
  });
});
