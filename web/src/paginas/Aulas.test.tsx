import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { AulaDaTurma } from "../api/tipos";
import { API, assinaturaFicticia, erroDaApi, servidor } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";

// Agora: segunda 21/12/2026, 12:00 em Brasília. A turma fictícia é de vôlei, segunda 18h.
beforeEach(() => congelarRelogio(SEGUNDA_MEIO_DIA));

const aulaHoje: AulaDaTurma = {
  data: "2026-12-21",
  inicio: "2026-12-21T21:00:00.000Z", // 18h
  fim: "2026-12-21T22:00:00.000Z",
  capacidade: 8,
  vagasRestantes: 5,
  euConfirmei: false,
  confirmacaoAberta: true,
};
const aulaSemanaQueVem: AulaDaTurma = { ...aulaHoje, data: "2026-12-28", inicio: "2026-12-28T21:00:00.000Z", fim: "2026-12-28T22:00:00.000Z" };

function comAulas(aulas: AulaDaTurma[]) {
  servidor.use(
    http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json([assinaturaFicticia])),
    http.get(`${API}/turmas/1/aulas`, () => HttpResponse.json(aulas)),
  );
}

// Abre a turma e devolve o bloco da aula do dia pedido ("21/12").
async function abrirAula(dia: RegExp) {
  const { usuario } = renderizarApp("/aulas");
  const turma = await screen.findByRole("article", { name: "Vôlei, segunda, 18:00" });
  await usuario.click(within(turma).getByRole("button", { name: "Ver aulas" }));
  return { usuario, aula: await within(turma).findByRole("group", { name: dia }) };
}

describe("aulas: confirmar presença", () => {
  it("sucesso: confirma, mostra o saldo novo e chama a rota da aula certa", async () => {
    let caminho = "";
    comAulas([aulaHoje, aulaSemanaQueVem]);
    servidor.use(
      http.post(`${API}/turmas/:id/aulas/:data/confirmacao`, ({ request }) => {
        caminho = new URL(request.url).pathname;
        return HttpResponse.json(
          { confirmacao: { id: 1, turmaId: 1, data: "2026-12-21", inicio: aulaHoje.inicio, status: "CONFIRMADA" }, saldo: 2 },
          { status: 201 },
        );
      }),
    );
    const { usuario, aula } = await abrirAula(/21\/12 às 18:00/);

    expect(await screen.findByText(/Você tem/)).toHaveTextContent("Você tem 3 créditos");
    expect(within(aula).getByText(/5 vagas de 8/)).toBeInTheDocument();
    await usuario.click(within(aula).getByRole("button", { name: "Confirmar" }));

    expect(await within(aula).findByText("Presença confirmada! Você ainda tem 2 créditos neste período.")).toBeInTheDocument();
    expect(caminho).toBe("/turmas/1/aulas/2026-12-21/confirmacao");
  });

  it("sem crédito (409): explica e oferece o atalho para os planos", async () => {
    comAulas([aulaHoje]);
    servidor.use(
      http.post(`${API}/turmas/:id/aulas/:data/confirmacao`, () => erroDaApi(409, "SEM_CREDITO", "Seus créditos deste período acabaram")),
    );
    const { usuario, aula } = await abrirAula(/21\/12/);

    await usuario.click(within(aula).getByRole("button", { name: "Confirmar" }));

    const alerta = await within(aula).findByRole("alert");
    expect(alerta).toHaveTextContent("Seus créditos de aula deste período acabaram.");
    expect(within(alerta).getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/plano");
  });

  it("aula lotada (409): mensagem amigável e a lista é atualizada", async () => {
    let lotou = false;
    servidor.use(
      http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json([assinaturaFicticia])),
      http.get(`${API}/turmas/1/aulas`, () => HttpResponse.json([{ ...aulaHoje, vagasRestantes: lotou ? 0 : 1 }])),
      http.post(`${API}/turmas/:id/aulas/:data/confirmacao`, () => {
        lotou = true;
        return erroDaApi(409, "AULA_LOTADA", "A aula está lotada");
      }),
    );
    const { usuario, aula } = await abrirAula(/21\/12/);

    await usuario.click(within(aula).getByRole("button", { name: "Confirmar" }));

    expect(await within(aula).findByRole("alert")).toHaveTextContent("Que pena, essa aula lotou.");
    expect(within(aula).queryByRole("link", { name: "Ver planos" })).not.toBeInTheDocument();
    // Depois de buscar de novo: lotada e com o botão desabilitado.
    expect(await within(aula).findByText(/Lotada de 8/)).toBeInTheDocument();
    expect(within(aula).getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });

  it("menos de 2h para a aula: botão desabilitado com o motivo", async () => {
    comAulas([{ ...aulaHoje, confirmacaoAberta: false, euConfirmei: true }]);
    const { aula } = await abrirAula(/21\/12/);

    expect(within(aula).getByRole("button", { name: "Desconfirmar" })).toBeDisabled();
    expect(within(aula).getByText("A confirmação fecha 2h antes da aula.")).toBeInTheDocument();
  });

  it("desconfirma e mostra o crédito devolvido", async () => {
    comAulas([{ ...aulaHoje, euConfirmei: true }]);
    servidor.use(
      http.delete(`${API}/turmas/:id/aulas/:data/confirmacao`, () =>
        HttpResponse.json({ confirmacao: { id: 1, turmaId: 1, data: "2026-12-21", inicio: aulaHoje.inicio, status: "DESCONFIRMADA" }, saldo: 4 }),
      ),
    );
    const { usuario, aula } = await abrirAula(/21\/12/);

    await usuario.click(within(aula).getByRole("button", { name: "Desconfirmar" }));

    expect(await within(aula).findByText("Presença desconfirmada. O crédito voltou: você tem 4 créditos.")).toBeInTheDocument();
  });
});

describe("aulas: lista", () => {
  it("sem plano: avisa e oferece o atalho para os planos", async () => {
    renderizarApp("/aulas");

    const aviso = await screen.findByText(/não tem um plano ativo/);
    expect(within(aviso).getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/plano");
  });

  it("filtra por modalidade pela API (?modalidade=)", async () => {
    const buscas: (string | null)[] = [];
    servidor.use(
      http.get(`${API}/turmas`, ({ request }) => {
        const modalidade = new URL(request.url).searchParams.get("modalidade");
        buscas.push(modalidade);
        return HttpResponse.json([]);
      }),
    );
    const { usuario } = renderizarApp("/aulas");

    await screen.findByText(/Nenhuma turma/);
    await usuario.click(screen.getByRole("button", { name: "Beach tennis kids" }));

    expect(await screen.findByRole("button", { name: "Beach tennis kids", pressed: true })).toBeInTheDocument();
    expect(buscas).toEqual([null, "BEACH_TENNIS_KIDS"]);
  });
});
