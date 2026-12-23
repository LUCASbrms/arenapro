import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { Assinatura } from "../api/tipos";
import { API, assinaturaFicticia, erroDaApi, servidor } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";

beforeEach(() => congelarRelogio(SEGUNDA_MEIO_DIA));

// Mensal com o mês 2 em aberto e já vencido (inadimplente).
const inadimplente: Assinatura = {
  ...assinaturaFicticia,
  financeiro: { situacao: "INADIMPLENTE", mesesEmAberto: 1, valorEmAberto: "120.00", vencimentoEmAberto: "2026-12-16T13:00:00.000Z" },
};

describe("plano: contratar", () => {
  it("sem plano: catálogo com aviso de pagamento simulado e contratação em 2 passos", async () => {
    let corpo: unknown;
    let contratou = false;
    servidor.use(
      http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json(contratou ? [assinaturaFicticia] : [])),
      http.post(`${API}/assinaturas`, async ({ request }) => {
        corpo = await request.json();
        contratou = true;
        return HttpResponse.json(
          { assinatura: assinaturaFicticia, pagamento: { id: 1, reservaId: null, periodoId: 100, status: "PAGO", valor: "120.00" } },
          { status: 201 },
        );
      }),
    );
    const { usuario } = renderizarApp("/plano");

    expect(await screen.findByRole("heading", { name: "Planos de aula" })).toBeInTheDocument();
    expect(await screen.findByText(/Pagamento simulado: este é um projeto de portfólio/)).toBeInTheDocument();

    const mensal = screen.getByRole("article", { name: "Mensal 1x por semana" });
    await usuario.click(within(mensal).getByRole("button", { name: "Contratar" }));
    // 2º passo: nada foi enviado ainda, e o aviso de simulado aparece de novo, junto do botão.
    expect(corpo).toBeUndefined();
    expect(within(mensal).getByText(/Pagamento simulado/)).toBeInTheDocument();
    await usuario.click(within(mensal).getByRole("button", { name: "Confirmar e pagar (simulado)" }));

    expect(await screen.findByText(/Plano Mensal 1x por semana contratado! Pagamento simulado de R\$\s120,00/)).toBeInTheDocument();
    expect(corpo).toEqual({ planoId: 2 });
    expect(screen.getByRole("heading", { name: "Meu plano" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Créditos" })).getByText("3")).toBeInTheDocument();
  });

  it("pagamento recusado (402): mostra a mensagem e continua no catálogo", async () => {
    servidor.use(http.post(`${API}/assinaturas`, () => erroDaApi(402, "PAGAMENTO_RECUSADO", "Pagamento recusado: cartão fictício recusado")));
    const { usuario } = renderizarApp("/plano");

    const avulsa = await screen.findByRole("article", { name: "Aula avulsa" });
    await usuario.click(within(avulsa).getByRole("button", { name: "Contratar" }));
    await usuario.click(within(avulsa).getByRole("button", { name: "Confirmar e pagar (simulado)" }));

    expect(await within(avulsa).findByRole("alert")).toHaveTextContent("Pagamento recusado: cartão fictício recusado");
    expect(screen.getByRole("heading", { name: "Planos de aula" })).toBeInTheDocument();
  });
});

describe("plano: meu plano", () => {
  it("mostra créditos, validade e mensalidade em dia; sem catálogo", async () => {
    servidor.use(http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json([assinaturaFicticia])));
    renderizarApp("/plano");

    expect(await screen.findByRole("heading", { name: "Meu plano" })).toBeInTheDocument();
    expect(screen.getByText(/Renova todo mês/)).toBeInTheDocument();
    expect(screen.getByText("Mensalidade em dia.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Catálogo de planos" })).not.toBeInTheDocument();
  });

  it("inadimplente: paga o mês em aberto; cancelar fica bloqueado com o motivo", async () => {
    let pagou = false;
    servidor.use(
      http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json([pagou ? assinaturaFicticia : inadimplente])),
      http.post(`${API}/assinaturas/10/pagar`, () => {
        pagou = true;
        return HttpResponse.json({
          pagamento: { id: 2, reservaId: null, periodoId: 101, status: "PAGO", valor: "120.00" },
          periodo: { ...assinaturaFicticia.periodoAtual, id: 101, numero: 2 },
        });
      }),
    );
    const { usuario } = renderizarApp("/plano");

    expect(await screen.findByText(/Mensalidade atrasada: 1 mês em aberto/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar plano" })).toBeDisabled();
    expect(screen.getByText(/pague antes a mensalidade em aberto/)).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: /Pagar mês em aberto \(R\$\s120,00\)/ }));

    expect(await screen.findByText("Mensalidade do mês 2 paga (pagamento simulado).")).toBeInTheDocument();
    expect(await screen.findByText("Mensalidade em dia.")).toBeInTheDocument();
  });

  it("cancela o mensal em 2 passos, explicando que vale até o fim do mês e não tem reembolso", async () => {
    let cancelou = false;
    servidor.use(
      http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json([assinaturaFicticia])),
      http.patch(`${API}/assinaturas/10/cancelar`, () => {
        cancelou = true;
        return HttpResponse.json({ ...assinaturaFicticia, renovaAutomaticamente: false, terminaEm: "2027-01-21T13:00:00.000Z" });
      }),
    );
    const { usuario } = renderizarApp("/plano");

    await usuario.click(await screen.findByRole("button", { name: "Cancelar plano" }));
    expect(screen.getByText(/continua valendo até/)).toHaveTextContent(/21\/01.*Não há reembolso/);
    expect(cancelou).toBe(false);

    await usuario.click(screen.getByRole("button", { name: "Sim, cancelar plano" }));

    expect(await screen.findByText(/Plano cancelado. Ele continua valendo até .*21\/01/)).toBeInTheDocument();
    expect(cancelou).toBe(true);
  });
});
