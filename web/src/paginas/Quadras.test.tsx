import { beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { Quadra } from "../api/tipos";
import { API, adminFicticio, erroDaApi, logadoComo, quadrasFicticias, servidor } from "../testes/servidor";
import { renderizarApp } from "../testes/renderizar";

// Quadras do ADMIN, com uma API falsa que guarda as mudanças: assim o teste confere que a
// lista é buscada de novo depois de cada ação.

let banco: Quadra[];
let corpos: unknown[];

beforeEach(() => {
  logadoComo(adminFicticio);
  banco = [...quadrasFicticias, { id: 3, nome: "Quadra Antiga", modalidades: ["FUNCIONAL"], coberta: false, ativa: false }];
  corpos = [];
  const mudar = (id: unknown, dados: Partial<Quadra>) => {
    banco = banco.map((q) => (q.id === Number(id) ? { ...q, ...dados } : q));
    return banco.find((q) => q.id === Number(id));
  };
  servidor.use(
    http.get(`${API}/quadras`, ({ request }) =>
      HttpResponse.json(new URL(request.url).searchParams.get("incluirInativas") === "true" ? banco : banco.filter((q) => q.ativa)),
    ),
    http.post(`${API}/quadras`, async ({ request }) => {
      const dados = (await request.json()) as Omit<Quadra, "id" | "ativa">;
      corpos.push(dados);
      const nova = { ...dados, id: 4, ativa: true };
      banco = [...banco, nova];
      return HttpResponse.json(nova, { status: 201 });
    }),
    http.patch(`${API}/quadras/:id/reativar`, ({ params }) => HttpResponse.json(mudar(params.id, { ativa: true }))),
    http.patch(`${API}/quadras/:id`, async ({ request, params }) => {
      const dados = (await request.json()) as Partial<Quadra>;
      corpos.push(dados);
      return HttpResponse.json(mudar(params.id, dados));
    }),
    http.delete(`${API}/quadras/:id`, ({ params }) => {
      mudar(params.id, { ativa: false });
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const cartao = async (nome: string) => within(await screen.findByRole("article", { name: nome }));

describe("quadras do ADMIN", () => {
  it("lista também as desativadas", async () => {
    renderizarApp("/quadras");

    expect((await cartao("Quadra 1")).getByText("Ativa")).toBeInTheDocument();
    expect((await cartao("Quadra Antiga")).getByText("Desativada")).toBeInTheDocument();
  });

  it("cria uma quadra", async () => {
    const { usuario } = renderizarApp("/quadras");
    await usuario.click(await screen.findByRole("button", { name: "Nova quadra" }));

    await usuario.type(screen.getByLabelText("Nome"), "Quadra Nova");
    await usuario.click(screen.getByLabelText("Futevôlei"));
    await usuario.click(screen.getByLabelText("Quadra coberta")); // começa marcada
    await usuario.click(screen.getByRole("button", { name: "Criar quadra" }));

    expect(await screen.findByText(/Quadra Nova criada/)).toBeInTheDocument();
    expect((await cartao("Quadra Nova")).getByText("Futevôlei · Descoberta")).toBeInTheDocument();
    expect(corpos).toEqual([{ nome: "Quadra Nova", modalidades: ["FUTEVOLEI"], coberta: false }]);
  });

  it("sem nome e sem modalidade: avisa e não chama a API; nome repetido (409): mostra a mensagem da API", async () => {
    const { usuario } = renderizarApp("/quadras");
    await usuario.click(await screen.findByRole("button", { name: "Nova quadra" }));

    await usuario.click(screen.getByRole("button", { name: "Criar quadra" }));
    expect(screen.getByLabelText("Nome")).toHaveAccessibleDescription(/pelo menos 2 letras/);
    expect(screen.getByText("Escolha pelo menos uma modalidade.")).toBeInTheDocument();
    expect(corpos).toEqual([]);

    servidor.use(http.post(`${API}/quadras`, () => erroDaApi(409, "NOME_EM_USO", 'Já existe uma quadra com o nome "Quadra 1"')));
    await usuario.type(screen.getByLabelText("Nome"), "Quadra 1");
    await usuario.click(screen.getByLabelText("Vôlei"));
    await usuario.click(screen.getByRole("button", { name: "Criar quadra" }));

    expect(await screen.findByRole("alert")).toHaveTextContent('Já existe uma quadra com o nome "Quadra 1"');
    expect(screen.getByLabelText("Nome")).toHaveValue("Quadra 1"); // o que foi digitado continua lá
  });

  it("edita uma quadra, começando com os dados atuais", async () => {
    const { usuario } = renderizarApp("/quadras");
    await usuario.click((await cartao("Quadra 2")).getByRole("button", { name: "Editar" }));

    expect(screen.getByLabelText("Beach tennis")).toBeChecked();
    await usuario.click(screen.getByLabelText("Vôlei"));
    await usuario.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByText("Quadra 2 atualizada.")).toBeInTheDocument();
    expect(corpos).toEqual([{ nome: "Quadra 2", modalidades: ["BEACH_TENNIS", "VOLEI"], coberta: true }]);
  });

  it("desativa só depois de confirmar, e reativa", async () => {
    const { usuario } = renderizarApp("/quadras");
    await usuario.click((await cartao("Quadra 1")).getByRole("button", { name: "Desativar" }));
    expect(screen.getByText(/O que já está marcado continua valendo/)).toBeInTheDocument();
    expect(banco[0].ativa).toBe(true); // o primeiro clique não muda nada

    await usuario.click(screen.getByRole("button", { name: "Sim, desativar" }));
    const reativar = await (await cartao("Quadra 1")).findByRole("button", { name: "Reativar" });
    expect(screen.getByText("Quadra 1 desativada.")).toBeInTheDocument();

    await usuario.click(reativar);
    expect(await (await cartao("Quadra 1")).findByText("Ativa")).toBeInTheDocument();
    expect(banco[0].ativa).toBe(true);
  });
});
