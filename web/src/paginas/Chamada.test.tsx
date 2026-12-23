import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { Chamada, SituacaoNaChamada } from "../api/tipos";
import { API, erroDaApi, logadoComo, professorFicticio, servidor, turmasFicticias } from "../testes/servidor";
import { SEGUNDA_MEIO_DIA, congelarRelogio, renderizarApp } from "../testes/renderizar";

// Professor logado; turma fictícia de vôlei às segundas 18h (21:00 UTC).
beforeEach(() => {
  logadoComo(professorFicticio);
  servidor.use(http.get(`${API}/turmas/minhas`, () => HttpResponse.json(turmasFicticias)));
});

const chamadaDeHoje: Chamada = {
  turmaId: 1,
  data: "2026-12-21",
  inicio: "2026-12-21T21:00:00.000Z",
  fim: "2026-12-21T22:00:00.000Z",
  capacidade: 8,
  alunos: [
    { confirmacaoId: 1, aluno: { id: 11, nome: "Ana Fictícia" }, status: "CONFIRMADA", chamadaEm: null },
    { confirmacaoId: 2, aluno: { id: 12, nome: "Bruno Fictício" }, status: "PRESENTE", chamadaEm: "2026-12-21T21:10:00.000Z" },
  ],
};

describe("chamada: antes do início", () => {
  it("de Minhas turmas até a aula de hoje: só leitura, explicando quando abre", async () => {
    congelarRelogio(SEGUNDA_MEIO_DIA); // 12:00, a aula é às 18:00
    servidor.use(http.get(`${API}/turmas/1/aulas/2026-12-21/chamada`, () => HttpResponse.json(chamadaDeHoje)));
    const { usuario } = renderizarApp("/minhas-turmas");

    const turma = await screen.findByRole("article", { name: "Vôlei, segunda, 18:00" });
    // 2 aulas que já começaram (07/12 e 14/12) e 2 próximas (hoje e 28/12).
    const aulas = within(turma).getAllByRole("link");
    expect(aulas.map((a) => a.getAttribute("href"))).toEqual([
      "/minhas-turmas/1/2026-12-07",
      "/minhas-turmas/1/2026-12-14",
      "/minhas-turmas/1/2026-12-21",
      "/minhas-turmas/1/2026-12-28",
    ]);
    expect(aulas[1]).toHaveTextContent("Fazer chamada");
    expect(aulas[2]).toHaveTextContent("Abre às 18:00");

    await usuario.click(aulas[2]);

    expect(await screen.findByText(/A chamada abre às 18:00/)).toBeInTheDocument();
    expect(screen.getByText("Ana Fictícia")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Presente" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar chamada" })).not.toBeInTheDocument();
  });

  it("aula sem confirmados: avisa", async () => {
    congelarRelogio(SEGUNDA_MEIO_DIA);
    servidor.use(http.get(`${API}/turmas/1/aulas/2026-12-21/chamada`, () => HttpResponse.json({ ...chamadaDeHoje, alunos: [] })));
    renderizarApp("/minhas-turmas/1/2026-12-21");

    expect(await screen.findByText("Ninguém confirmou presença nesta aula.")).toBeInTheDocument();
  });
});

describe("chamada: depois do início", () => {
  it("marca presenças, corrige quem já estava marcado e salva tudo num PATCH", async () => {
    congelarRelogio("2026-12-21T21:30:00.000Z"); // 18:30, aula em andamento
    let corpo: { presencas: { alunoId: number; situacao: SituacaoNaChamada }[] } | undefined;
    servidor.use(
      http.get(`${API}/turmas/1/aulas/2026-12-21/chamada`, () => HttpResponse.json(chamadaDeHoje)),
      http.patch(`${API}/turmas/1/aulas/2026-12-21/chamada`, async ({ request }) => {
        corpo = (await request.json()) as typeof corpo;
        return HttpResponse.json({
          ...chamadaDeHoje,
          alunos: chamadaDeHoje.alunos.map((a) => ({
            ...a,
            status: corpo!.presencas.find((p) => p.alunoId === a.aluno.id)!.situacao,
            chamadaEm: "2026-12-21T21:30:00.000Z",
          })),
        });
      }),
    );
    const { usuario } = renderizarApp("/minhas-turmas/1/2026-12-21");

    const ana = await screen.findByRole("group", { name: "Presença de Ana Fictícia" });
    const bruno = screen.getByRole("group", { name: "Presença de Bruno Fictício" });
    // O que já estava gravado aparece marcado.
    expect(within(bruno).getByRole("button", { name: "Presente" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Falta marcar 1 aluno(s).")).toBeInTheDocument();

    await usuario.click(within(ana).getByRole("button", { name: "Presente" }));
    await usuario.click(within(bruno).getByRole("button", { name: "Faltou" })); // corrigindo
    await usuario.click(screen.getByRole("button", { name: "Salvar chamada" }));

    expect(await screen.findByText("Chamada salva.")).toBeInTheDocument();
    expect(corpo?.presencas).toEqual(
      expect.arrayContaining([
        { alunoId: 11, situacao: "PRESENTE" },
        { alunoId: 12, situacao: "FALTOU" },
      ]),
    );
    expect(corpo?.presencas).toHaveLength(2);
    expect(within(bruno).getByRole("button", { name: "Faltou" })).toHaveAttribute("aria-pressed", "true");
  });

  it("erro da API ao salvar: mostra a mensagem e mantém as marcações", async () => {
    congelarRelogio("2026-12-21T21:30:00.000Z");
    servidor.use(
      http.get(`${API}/turmas/1/aulas/2026-12-21/chamada`, () => HttpResponse.json(chamadaDeHoje)),
      http.patch(`${API}/turmas/1/aulas/2026-12-21/chamada`, () =>
        erroDaApi(422, "ALUNO_NAO_CONFIRMADO", "O aluno 11 não confirmou presença nesta aula"),
      ),
    );
    const { usuario } = renderizarApp("/minhas-turmas/1/2026-12-21");

    const ana = await screen.findByRole("group", { name: "Presença de Ana Fictícia" });
    await usuario.click(within(ana).getByRole("button", { name: "Faltou" }));
    await usuario.click(screen.getByRole("button", { name: "Salvar chamada" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("O aluno 11 não confirmou presença nesta aula");
    expect(within(ana).getByRole("button", { name: "Faltou" })).toHaveAttribute("aria-pressed", "true");
  });
});
