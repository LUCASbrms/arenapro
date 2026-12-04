import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";

// Testes de integração: o Supertest faz requisições HTTP reais ao app Express
// (sem subir servidor em porta) e o Prisma acessa o banco de teste de verdade.

// Dados fictícios
const quadraValida = { nome: "Quadra Teste", modalidades: ["BEACH_TENNIS", "VOLEI"] };

function criarNoBanco(dados: { nome: string; ativa?: boolean }) {
  return prisma.quadra.create({ data: { modalidades: ["FUTEVOLEI"], ...dados } });
}

describe("POST /quadras", () => {
  it("cria uma quadra e retorna 201", async () => {
    const res = await request(app).post("/quadras").send(quadraValida);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ...quadraValida, coberta: true, ativa: true });
    expect(res.body.id).toEqual(expect.any(Number));
  });

  it("remove espaços nas pontas do nome", async () => {
    const res = await request(app).post("/quadras").send({ ...quadraValida, nome: "  Quadra A  " });

    expect(res.status).toBe(201);
    expect(res.body.nome).toBe("Quadra A");
  });

  it("retorna 400 com detalhes quando os dados são inválidos", async () => {
    const res = await request(app).post("/quadras").send({ nome: "Q", modalidades: [] });

    expect(res.status).toBe(400);
    expect(res.body.erro.codigo).toBe("VALIDACAO");
    const campos = res.body.erro.detalhes.map((d: { campo: string }) => d.campo);
    expect(campos).toEqual(expect.arrayContaining(["nome", "modalidades"]));
  });

  it("retorna 400 para modalidade inexistente", async () => {
    const res = await request(app).post("/quadras").send({ nome: "Quadra X", modalidades: ["SURFE"] });

    expect(res.status).toBe(400);
  });

  it("retorna 400 para campos desconhecidos (ex.: ativa)", async () => {
    const res = await request(app).post("/quadras").send({ ...quadraValida, ativa: false });

    expect(res.status).toBe(400);
  });

  it("retorna 409 quando o nome já existe", async () => {
    await criarNoBanco({ nome: quadraValida.nome });

    const res = await request(app).post("/quadras").send(quadraValida);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("NOME_EM_USO");
  });

  it("retorna 400 para JSON malformado", async () => {
    const res = await request(app)
      .post("/quadras")
      .set("Content-Type", "application/json")
      .send('{"nome": ');

    expect(res.status).toBe(400);
    expect(res.body.erro.codigo).toBe("JSON_INVALIDO");
  });
});

describe("GET /quadras", () => {
  beforeEach(async () => {
    await criarNoBanco({ nome: "Quadra B" });
    await criarNoBanco({ nome: "Quadra A" });
    await criarNoBanco({ nome: "Quadra Inativa", ativa: false });
  });

  it("lista só as ativas, em ordem alfabética", async () => {
    const res = await request(app).get("/quadras");

    expect(res.status).toBe(200);
    expect(res.body.map((q: { nome: string }) => q.nome)).toEqual(["Quadra A", "Quadra B"]);
  });

  it("inclui as inativas com ?incluirInativas=true", async () => {
    const res = await request(app).get("/quadras?incluirInativas=true");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
  });

  it("retorna 400 para valor inválido em incluirInativas", async () => {
    const res = await request(app).get("/quadras?incluirInativas=talvez");

    expect(res.status).toBe(400);
  });
});

describe("GET /quadras/:id", () => {
  it("retorna a quadra", async () => {
    const quadra = await criarNoBanco({ nome: "Quadra 1" });

    const res = await request(app).get(`/quadras/${quadra.id}`);

    expect(res.status).toBe(200);
    expect(res.body.nome).toBe("Quadra 1");
  });

  it("retorna 404 quando não existe", async () => {
    const res = await request(app).get("/quadras/999999");

    expect(res.status).toBe(404);
    expect(res.body.erro.codigo).toBe("QUADRA_NAO_ENCONTRADA");
  });

  it("retorna 400 para id inválido", async () => {
    const res = await request(app).get("/quadras/abc");

    expect(res.status).toBe(400);
  });
});

describe("PATCH /quadras/:id", () => {
  it("edita só os campos enviados", async () => {
    const quadra = await criarNoBanco({ nome: "Quadra 1" });

    const res = await request(app).patch(`/quadras/${quadra.id}`).send({ coberta: false });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nome: "Quadra 1", coberta: false, modalidades: ["FUTEVOLEI"] });
  });

  it("permite reenviar o próprio nome", async () => {
    const quadra = await criarNoBanco({ nome: "Quadra 1" });

    const res = await request(app).patch(`/quadras/${quadra.id}`).send({ nome: "Quadra 1" });

    expect(res.status).toBe(200);
  });

  it("retorna 409 ao usar o nome de outra quadra", async () => {
    await criarNoBanco({ nome: "Quadra 1" });
    const quadra2 = await criarNoBanco({ nome: "Quadra 2" });

    const res = await request(app).patch(`/quadras/${quadra2.id}`).send({ nome: "Quadra 1" });

    expect(res.status).toBe(409);
  });

  it("retorna 400 com body vazio", async () => {
    const quadra = await criarNoBanco({ nome: "Quadra 1" });

    const res = await request(app).patch(`/quadras/${quadra.id}`).send({});

    expect(res.status).toBe(400);
  });

  it("retorna 404 quando não existe", async () => {
    const res = await request(app).patch("/quadras/999999").send({ coberta: false });

    expect(res.status).toBe(404);
  });
});

describe("DELETE /quadras/:id", () => {
  it("desativa a quadra (soft delete) e retorna 204", async () => {
    const quadra = await criarNoBanco({ nome: "Quadra 1" });

    const res = await request(app).delete(`/quadras/${quadra.id}`);

    expect(res.status).toBe(204);
    // Continua no banco, só que inativa
    const noBanco = await prisma.quadra.findUnique({ where: { id: quadra.id } });
    expect(noBanco?.ativa).toBe(false);
    // E some da listagem padrão
    const lista = await request(app).get("/quadras");
    expect(lista.body).toHaveLength(0);
  });

  it("retorna 404 quando não existe", async () => {
    const res = await request(app).delete("/quadras/999999");

    expect(res.status).toBe(404);
  });
});

describe("rota inexistente", () => {
  it("retorna 404 no formato padrão", async () => {
    const res = await request(app).get("/nao-existe");

    expect(res.status).toBe(404);
    expect(res.body.erro.codigo).toBe("ROTA_NAO_ENCONTRADA");
  });
});
