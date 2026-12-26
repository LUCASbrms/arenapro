import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { UserEvent } from "@testing-library/user-event";
import { API, adminFicticio, erroDaApi, logadoComo, servidor, turmasFicticias } from "../testes/servidor";
import { renderizarApp } from "../testes/renderizar";

// Turmas do ADMIN: lista e criação em 2 passos (preencher e confirmar).

beforeEach(() => logadoComo(adminFicticio));

// Quadra 2 (só beach tennis), terça, 19h.
async function preencher(usuario: UserEvent) {
  await usuario.click(await screen.findByRole("button", { name: "Nova turma" }));
  await screen.findByRole("option", { name: "Quadra 2" });
  await screen.findByRole("option", { name: "Professor Fictício" });
  await usuario.selectOptions(screen.getByLabelText("Quadra"), "Quadra 2");
  await usuario.selectOptions(screen.getByLabelText("Modalidade"), "Beach tennis");
  await usuario.selectOptions(screen.getByLabelText("Professor"), "Professor Fictício");
  await usuario.selectOptions(screen.getByLabelText("Dia da semana"), "terça");
  await usuario.selectOptions(screen.getByLabelText("Horário"), "19:00");
}

describe("turmas do ADMIN", () => {
  it("cria uma turma depois de revisar e recarrega a lista", async () => {
    let corpo: unknown;
    const nova = { ...turmasFicticias[0], id: 2, modalidade: "BEACH_TENNIS", diaSemana: 2, hora: 19, quadra: { id: 2, nome: "Quadra 2" } };
    servidor.use(
      http.get(`${API}/turmas`, () => HttpResponse.json(corpo ? [...turmasFicticias, nova] : turmasFicticias)),
      http.post(`${API}/turmas`, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json(nova, { status: 201 });
      }),
    );
    const { usuario } = renderizarApp("/turmas");
    await preencher(usuario);

    await usuario.click(screen.getByRole("button", { name: "Revisar" }));
    expect(screen.getByText(/bloqueada para reservas/)).toHaveTextContent(/Beach tennis, terça, 19:00.*Quadra 2.*Professor Fictício/);
    expect(corpo).toBeUndefined(); // revisar não grava

    await usuario.click(screen.getByRole("button", { name: "Criar turma" }));

    expect(await screen.findByText(/Turma criada: Beach tennis, terça, 19:00/)).toBeInTheDocument();
    // Números de verdade (a API recusa texto), sem capacidade nem vigência.
    expect(corpo).toEqual({ quadraId: 2, modalidade: "BEACH_TENNIS", professorId: 2, diaSemana: 2, hora: 19 });
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
  });

  it("só oferece as modalidades da quadra, e trocar de quadra limpa a que não serve", async () => {
    const { usuario } = renderizarApp("/turmas");
    await usuario.click(await screen.findByRole("button", { name: "Nova turma" }));
    await screen.findByRole("option", { name: "Quadra 1" });
    expect(screen.getByLabelText(/^Modalidade/)).toBeDisabled();

    await usuario.selectOptions(screen.getByLabelText("Quadra"), "Quadra 1");
    const opcoes = within(screen.getByLabelText("Modalidade")).getAllByRole("option");
    expect(opcoes.map((o) => o.textContent)).toEqual(["Escolha…", "Vôlei", "Beach tennis kids"]);

    await usuario.selectOptions(screen.getByLabelText("Modalidade"), "Vôlei");
    await usuario.selectOptions(screen.getByLabelText("Quadra"), "Quadra 2");
    expect(screen.getByLabelText("Modalidade")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Revisar" })).toBeDisabled();
  });

  it("horário ocupado (409): mostra a mensagem da API e mantém o que foi escolhido", async () => {
    servidor.use(
      http.post(`${API}/turmas`, () => erroDaApi(409, "HORARIO_INDISPONIVEL", "Já existe uma turma nesta quadra neste dia e horário")),
    );
    const { usuario } = renderizarApp("/turmas");
    await preencher(usuario);
    await usuario.click(screen.getByRole("button", { name: "Revisar" }));
    await usuario.click(screen.getByRole("button", { name: "Criar turma" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma turma nesta quadra neste dia e horário");
    expect(screen.getByLabelText("Quadra")).toHaveValue("2");
    expect(screen.getByRole("button", { name: "Revisar" })).toBeEnabled();
  });
});
