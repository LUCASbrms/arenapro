import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { usuarioDoPapel } from "./helpers/auth";

// Testes de integração das reservas, no banco de teste real.
// Datas fixas em 2030 (sempre no futuro) e em 2020 (sempre no passado),
// escritas com o fuso de Brasília (-03:00) para ficar claro qual é a hora local.

const AS_19H = "2030-03-10T19:00:00-03:00"; // = 22:00 UTC
const AS_20H = "2030-03-10T20:00:00-03:00";

function criarQuadra(nome = "Quadra Teste", ativa = true) {
  return prisma.quadra.create({ data: { nome, modalidades: ["BEACH_TENNIS"], ativa } });
}

// Insere direto no banco, sem passar pela API (para montar cenários).
// expiraEm padrão = início do jogo (prazo de pagamento ainda aberto para datas futuras).
function inserirReserva(dados: {
  quadraId: number;
  clienteId: number;
  inicio: string;
  fim: string;
  status?: "PENDENTE" | "CONFIRMADA" | "CANCELADA" | "REALIZADA";
  expiraEm?: string;
}) {
  return prisma.reserva.create({
    data: {
      ...dados,
      inicio: new Date(dados.inicio),
      fim: new Date(dados.fim),
      expiraEm: new Date(dados.expiraEm ?? dados.inicio),
      valor: "100.00",
    },
  });
}

let quadra: { id: number };
let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
beforeEach(async () => {
  quadra = await criarQuadra();
  aluno = await usuarioDoPapel("ALUNO");
});

describe("POST /reservas", () => {
  it("cria reserva de 1 hora, PENDENTE, MANUAL e do usuário logado", async () => {
    const res = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: AS_19H });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: "2030-03-10T22:00:00.000Z", // resposta sempre em UTC
      fim: "2030-03-10T23:00:00.000Z", // RN02: 1 hora
      status: "PENDENTE", // RN05: só confirma após o pagamento
      origem: "MANUAL",
      valor: "100.00",
    });
  });

  it("aceita origem IA, só informativa: valor, status e prazo são os mesmos da MANUAL", async () => {
    const res = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: AS_19H, origem: "IA" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ origem: "IA", status: "PENDENTE", valor: "100.00", fim: "2030-03-10T23:00:00.000Z" });
  });

  it("retorna 401 sem token", async () => {
    const res = await request(app).post("/reservas").send({ quadraId: quadra.id, inicio: AS_19H });
    expect(res.status).toBe(401);
  });

  it.each([
    ["status", { status: "CONFIRMADA" }],
    ["valor", { valor: 1 }],
    ["fim", { fim: "2030-03-10T23:00:00-03:00" }],
    ["clienteId", { clienteId: 999 }],
    ["origem com valor desconhecido", { origem: "WHATSAPP" }],
  ])("rejeita o campo %s no body (400)", async (_campo, extra) => {
    const res = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: AS_19H, ...extra });

    expect(res.status).toBe(400);
    expect(await prisma.reserva.count()).toBe(0);
  });

  it.each([
    ["sem fuso", "2030-03-10T19:00:00"],
    ["fora da hora cheia", "2030-03-10T19:30:00-03:00"],
    ["hora cheia em UTC, mas não em Brasília (fuso com meia hora)", "2030-03-10T19:00:00+05:30"],
    ["texto qualquer", "amanhã às 19h"],
  ])("rejeita inicio %s (400)", async (_caso, inicio) => {
    const res = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio });

    expect(res.status).toBe(400);
    expect(res.body.erro.codigo).toBe("VALIDACAO");
  });

  it("aceita o mesmo instante escrito em UTC", async () => {
    const res = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: "2030-03-10T22:00:00Z" });

    expect(res.status).toBe(201);
  });

  it("retorna 422 para horário no passado", async () => {
    const res = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: "2020-03-10T19:00:00-03:00" });

    expect(res.status).toBe(422);
    expect(res.body.erro.codigo).toBe("HORARIO_NO_PASSADO");
  });

  it("retorna 404 para quadra inexistente e 422 para quadra inativa", async () => {
    const inativa = await criarQuadra("Quadra Inativa", false);

    const inexistente = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: inativa.id + 1000, inicio: AS_19H });
    const desativada = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: inativa.id, inicio: AS_19H });

    expect(inexistente.status).toBe(404);
    expect(desativada.status).toBe(422);
    expect(desativada.body.erro.codigo).toBe("QUADRA_INATIVA");
  });

  it("aceita feriado e madrugada (RN03: a arena funciona todos os dias)", async () => {
    const natal = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: "2030-12-25T03:00:00-03:00" });

    expect(natal.status).toBe(201);
  });
});

describe("conflito de horário (RN01)", () => {
  it("duas reservas simultâneas no mesmo horário: uma passa e a outra recebe 409", async () => {
    const outroAluno = await usuarioDoPapel("ALUNO");
    const corpo = { quadraId: quadra.id, inicio: AS_19H };

    // Promise.all dispara as duas requisições ao mesmo tempo, sem esperar uma terminar.
    const respostas = await Promise.all([
      request(app).post("/reservas").set(aluno.header).send(corpo),
      request(app).post("/reservas").set(outroAluno.header).send(corpo),
    ]);

    const status = respostas.map((r) => r.status).sort();
    expect(status).toEqual([201, 409]);
    const recusada = respostas.find((r) => r.status === 409)!;
    expect(recusada.body.erro.codigo).toBe("HORARIO_INDISPONIVEL");
    expect(await prisma.reserva.count()).toBe(1);
  });

  it("várias requisições simultâneas: só uma é criada", async () => {
    const corpo = { quadraId: quadra.id, inicio: AS_19H };

    const respostas = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post("/reservas").set(aluno.header).send(corpo)),
    );

    expect(respostas.filter((r) => r.status === 201)).toHaveLength(1);
    expect(respostas.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await prisma.reserva.count()).toBe(1);
  });

  it("a trava está no banco: insert direto com período sobreposto também falha", async () => {
    await inserirReserva({
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: "2030-03-10T19:00:00-03:00",
      fim: "2030-03-10T20:00:00-03:00",
    });

    // Sobreposição parcial (19:30-20:30), sem passar pela API nem pelo service.
    await expect(
      inserirReserva({
        quadraId: quadra.id,
        clienteId: aluno.usuario.id,
        inicio: "2030-03-10T19:30:00-03:00",
        fim: "2030-03-10T20:30:00-03:00",
      }),
    ).rejects.toThrow("reservas_sem_sobreposicao");
  });

  it("o banco recusa fim antes do início (CHECK)", async () => {
    await expect(
      inserirReserva({ quadraId: quadra.id, clienteId: aluno.usuario.id, inicio: AS_20H, fim: AS_19H }),
    ).rejects.toThrow("reservas_fim_depois_do_inicio");
  });

  it("horários vizinhos não conflitam (19h-20h e 20h-21h)", async () => {
    const primeira = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });
    const segunda = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_20H });

    expect([primeira.status, segunda.status]).toEqual([201, 201]);
  });

  it("mesmo horário em outra quadra é permitido", async () => {
    const outraQuadra = await criarQuadra("Quadra 2");

    const a = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });
    const b = await request(app).post("/reservas").set(aluno.header).send({ quadraId: outraQuadra.id, inicio: AS_19H });

    expect([a.status, b.status]).toEqual([201, 201]);
  });

  it("reserva cancelada libera o horário", async () => {
    const primeira = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });
    await request(app).patch(`/reservas/${primeira.body.id}/cancelar`).set(aluno.header);

    const nova = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });

    expect(nova.status).toBe(201);
  });

  it("reserva REALIZADA continua ocupando o horário", async () => {
    await inserirReserva({
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: AS_19H,
      fim: AS_20H,
      status: "REALIZADA",
    });

    const res = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });

    expect(res.status).toBe(409);
  });
});

describe("GET /reservas/minhas", () => {
  it("lista só as reservas do usuário logado, em ordem de início", async () => {
    const outroAluno = await usuarioDoPapel("ALUNO");
    await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_20H });
    await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });
    await request(app)
      .post("/reservas")
      .set(outroAluno.header)
      .send({ quadraId: quadra.id, inicio: "2030-03-11T19:00:00-03:00" });

    const res = await request(app).get("/reservas/minhas").set(aluno.header);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.map((r: { inicio: string }) => r.inicio)).toEqual([
      "2030-03-10T22:00:00.000Z",
      "2030-03-10T23:00:00.000Z",
    ]);
    expect(res.body[0].quadra).toEqual({ id: quadra.id, nome: "Quadra Teste" });
  });

  it("retorna 401 sem token", async () => {
    expect((await request(app).get("/reservas/minhas")).status).toBe(401);
  });
});

describe("GET /reservas?quadraId&dia", () => {
  it("usa o dia de Brasília: 22h do dia 10 (01h UTC do dia 11) aparece no dia 10", async () => {
    await inserirReserva({
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: "2030-03-10T22:00:00-03:00",
      fim: "2030-03-10T23:00:00-03:00",
    });

    const dia10 = await request(app).get(`/reservas?quadraId=${quadra.id}&dia=2030-03-10`).set(aluno.header);
    const dia11 = await request(app).get(`/reservas?quadraId=${quadra.id}&dia=2030-03-11`).set(aluno.header);

    expect(dia10.body).toHaveLength(1);
    expect(dia11.body).toHaveLength(0);
  });

  it("inclui 00h e 23h do dia; não inclui a reserva que termina à meia-noite do dia anterior", async () => {
    const reserva = (inicio: string, fim: string) =>
      inserirReserva({ quadraId: quadra.id, clienteId: aluno.usuario.id, inicio, fim });
    await reserva("2030-03-09T23:00:00-03:00", "2030-03-10T00:00:00-03:00"); // dia 9
    await reserva("2030-03-10T00:00:00-03:00", "2030-03-10T01:00:00-03:00"); // dia 10
    await reserva("2030-03-10T23:00:00-03:00", "2030-03-11T00:00:00-03:00"); // dia 10

    const res = await request(app).get(`/reservas?quadraId=${quadra.id}&dia=2030-03-10`).set(aluno.header);

    expect(res.body.map((r: { inicio: string }) => r.inicio)).toEqual([
      "2030-03-10T03:00:00.000Z",
      "2030-03-11T02:00:00.000Z",
    ]);
  });

  it("não mostra canceladas, outras quadras nem dados do cliente", async () => {
    const outraQuadra = await criarQuadra("Quadra 2");
    await inserirReserva({ quadraId: quadra.id, clienteId: aluno.usuario.id, inicio: AS_19H, fim: AS_20H });
    await inserirReserva({
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: AS_20H,
      fim: "2030-03-10T21:00:00-03:00",
      status: "CANCELADA",
    });
    await inserirReserva({ quadraId: outraQuadra.id, clienteId: aluno.usuario.id, inicio: AS_19H, fim: AS_20H });

    const outroAluno = await usuarioDoPapel("ALUNO");
    const res = await request(app).get(`/reservas?quadraId=${quadra.id}&dia=2030-03-10`).set(outroAluno.header);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0]).sort()).toEqual(["fim", "id", "inicio", "quadraId", "status"]);
  });

  it.each([
    ["sem dia", (id: number) => `/reservas?quadraId=${id}`],
    ["dia em formato errado", (id: number) => `/reservas?quadraId=${id}&dia=10/03/2030`],
    ["dia inexistente", (id: number) => `/reservas?quadraId=${id}&dia=2030-02-30`],
    ["sem quadraId", () => `/reservas?dia=2030-03-10`],
  ])("retorna 400 %s", async (_caso, url) => {
    const res = await request(app).get(url(quadra.id)).set(aluno.header);
    expect(res.status).toBe(400);
  });

  it("retorna 404 para quadra inexistente", async () => {
    const res = await request(app).get(`/reservas?quadraId=${quadra.id + 1000}&dia=2030-03-10`).set(aluno.header);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /reservas/:id/cancelar", () => {
  async function reservarAs19h() {
    const res = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: AS_19H });
    return res.body.id as number;
  }

  it("o dono cancela a própria reserva", async () => {
    const id = await reservarAs19h();

    const res = await request(app).patch(`/reservas/${id}/cancelar`).set(aluno.header);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CANCELADA");
  });

  it("ADMIN cancela reserva de qualquer cliente", async () => {
    const id = await reservarAs19h();
    const admin = await usuarioDoPapel("ADMIN");

    const res = await request(app).patch(`/reservas/${id}/cancelar`).set(admin.header);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CANCELADA");
  });

  it.each(["ALUNO", "PROFESSOR"] as const)("%s não cancela reserva de outra pessoa (403)", async (papel) => {
    const id = await reservarAs19h();
    const outro = await usuarioDoPapel(papel);

    const res = await request(app).patch(`/reservas/${id}/cancelar`).set(outro.header);

    expect(res.status).toBe(403);
    expect((await prisma.reserva.findUnique({ where: { id } }))?.status).toBe("PENDENTE");
  });

  it("retorna 409 ao cancelar de novo", async () => {
    const id = await reservarAs19h();
    await request(app).patch(`/reservas/${id}/cancelar`).set(aluno.header);

    const res = await request(app).patch(`/reservas/${id}/cancelar`).set(aluno.header);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_NAO_CANCELAVEL");
  });

  it("dois cancelamentos simultâneos: só um altera a reserva", async () => {
    const id = await reservarAs19h();

    const respostas = await Promise.all([
      request(app).patch(`/reservas/${id}/cancelar`).set(aluno.header),
      request(app).patch(`/reservas/${id}/cancelar`).set(aluno.header),
    ]);

    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("retorna 409 para reserva que já começou", async () => {
    const passada = await inserirReserva({
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: "2020-03-10T19:00:00-03:00",
      fim: "2020-03-10T20:00:00-03:00",
    });

    const res = await request(app).patch(`/reservas/${passada.id}/cancelar`).set(aluno.header);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_JA_INICIADA");
  });

  it("retorna 404 para reserva inexistente e 401 sem token", async () => {
    expect((await request(app).patch("/reservas/999999/cancelar").set(aluno.header)).status).toBe(404);
    expect((await request(app).patch("/reservas/1/cancelar")).status).toBe(401);
  });
});
