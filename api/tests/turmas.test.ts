import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { usuarioDoPapel } from "./helpers/auth";
import { quadraNoBanco } from "./helpers/turmas";

// Testes do cadastro de turmas (RF04) e de como a aula ocupa a quadra junto com as reservas.
// Datas fixas: 12/03/2030 é uma terça (sempre no futuro); 10/03/2020 também é terça (passado).
// Turma de terça (diaSemana 2) às 19h = aula das 19h às 20h em Brasília.

const TERCA_19H_2030 = "2030-03-12T19:00:00-03:00";
const TERCA_20H_2030 = "2030-03-12T20:00:00-03:00";

let admin: Awaited<ReturnType<typeof usuarioDoPapel>>;
let professor: Awaited<ReturnType<typeof usuarioDoPapel>>;
let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
let quadra: { id: number };

beforeEach(async () => {
  admin = await usuarioDoPapel("ADMIN");
  professor = await usuarioDoPapel("PROFESSOR");
  aluno = await usuarioDoPapel("ALUNO");
  quadra = await quadraNoBanco();
});

function corpoTurma(extra: Record<string, unknown> = {}) {
  return { modalidade: "BEACH_TENNIS", professorId: professor.usuario.id, quadraId: quadra.id, diaSemana: 2, hora: 19, ...extra };
}

function criarTurma(extra: Record<string, unknown> = {}) {
  return request(app).post("/turmas").set(admin.header).send(corpoTurma(extra));
}

function inserirReserva(inicio: string, fim: string, status: "PENDENTE" | "CONFIRMADA" | "CANCELADA" | "REALIZADA", expiraEm = inicio) {
  return prisma.reserva.create({
    data: {
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio: new Date(inicio),
      fim: new Date(fim),
      status,
      valor: "100.00",
      expiraEm: new Date(expiraEm),
    },
  });
}

describe("POST /turmas (cadastro)", () => {
  it("ADMIN cria a turma: capacidade 8, ativa, com professor e quadra sem dados sensíveis", async () => {
    const res = await criarTurma();

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      modalidade: "BEACH_TENNIS",
      diaSemana: 2,
      hora: 19,
      capacidade: 8,
      ativa: true,
      professor: { id: professor.usuario.id, nome: professor.usuario.nome },
      quadra: { id: quadra.id },
    });
    expect(res.body.professor.senhaHash).toBeUndefined();
    expect(new Date(res.body.vigenteDesde).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("BEACH_TENNIS_KIDS tem capacidade 6", async () => {
    const res = await criarTurma({ modalidade: "BEACH_TENNIS_KIDS" });
    expect(res.status).toBe(201);
    expect(res.body.capacidade).toBe(6);
  });

  it("sem token -> 401; ALUNO e PROFESSOR -> 403", async () => {
    expect((await request(app).post("/turmas").send(corpoTurma())).status).toBe(401);
    expect((await request(app).post("/turmas").set(aluno.header).send(corpoTurma())).status).toBe(403);
    expect((await request(app).post("/turmas").set(professor.header).send(corpoTurma())).status).toBe(403);
  });

  it.each([
    ["capacidade (decidida pela API)", { capacidade: 20 }],
    ["diaSemana 0", { diaSemana: 0 }],
    ["diaSemana 8", { diaSemana: 8 }],
    ["hora 24", { hora: 24 }],
    ["hora quebrada", { hora: 19.5 }],
    ["modalidade inexistente", { modalidade: "SURF" }],
  ])("400 com %s", async (_nome, extra) => {
    const res = await criarTurma(extra);
    expect(res.status).toBe(400);
    expect(res.body.erro.codigo).toBe("VALIDACAO");
  });

  it("quadra inexistente -> 404; inativa -> 422; sem a modalidade -> 422", async () => {
    expect((await criarTurma({ quadraId: quadra.id + 1000 })).body.erro.codigo).toBe("QUADRA_NAO_ENCONTRADA");

    const inativa = await prisma.quadra.create({ data: { nome: "Inativa", modalidades: ["BEACH_TENNIS"], ativa: false } });
    const res = await criarTurma({ quadraId: inativa.id });
    expect(res.status).toBe(422);
    expect(res.body.erro.codigo).toBe("QUADRA_INATIVA");

    const deVolei = await quadraNoBanco(["VOLEI"]);
    const res2 = await criarTurma({ quadraId: deVolei.id });
    expect(res2.status).toBe(422);
    expect(res2.body.erro.codigo).toBe("MODALIDADE_NAO_ATENDIDA");
  });

  it("professorId de quem não é PROFESSOR (ou não existe) -> 422", async () => {
    for (const professorId of [aluno.usuario.id, admin.usuario.id, 999999]) {
      const res = await criarTurma({ professorId });
      expect(res.status).toBe(422);
      expect(res.body.erro.codigo).toBe("PROFESSOR_INVALIDO");
    }
  });
});

describe("GET /turmas", () => {
  it("qualquer usuário logado lista as ativas, filtrando por modalidade", async () => {
    await criarTurma();
    await criarTurma({ modalidade: "BEACH_TENNIS_KIDS", hora: 9 });

    const todas = await request(app).get("/turmas").set(aluno.header);
    expect(todas.status).toBe(200);
    expect(todas.body.map((t: { hora: number }) => t.hora)).toEqual([9, 19]); // ordem: dia, hora

    const kids = await request(app).get("/turmas?modalidade=BEACH_TENNIS_KIDS").set(aluno.header);
    expect(kids.body).toHaveLength(1);
    expect((await request(app).get("/turmas")).status).toBe(401);
  });
});

describe("GET /turmas/minhas", () => {
  it("o professor vê só as turmas ativas dele, com professor e quadra resumidos", async () => {
    const outroProfessor = await usuarioDoPapel("PROFESSOR");
    const minha = await criarTurma();
    await criarTurma({ professorId: outroProfessor.usuario.id, hora: 9 });
    const inativa = await criarTurma({ hora: 7 });
    await prisma.turma.update({ where: { id: inativa.body.id }, data: { ativa: false } });

    const res = await request(app).get("/turmas/minhas").set(professor.header);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: minha.body.id,
      professor: { id: professor.usuario.id, nome: professor.usuario.nome },
      quadra: { id: quadra.id },
    });
    expect(res.body[0].professor).not.toHaveProperty("senhaHash");

    const doOutro = await request(app).get("/turmas/minhas").set(outroProfessor.header);
    expect(doOutro.body.map((t: { hora: number }) => t.hora)).toEqual([9]);
  });

  it("professor sem turmas -> lista vazia", async () => {
    const res = await request(app).get("/turmas/minhas").set(professor.header);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("ALUNO e ADMIN -> 403; sem token -> 401", async () => {
    expect((await request(app).get("/turmas/minhas").set(aluno.header)).status).toBe(403);
    expect((await request(app).get("/turmas/minhas").set(admin.header)).status).toBe(403);
    expect((await request(app).get("/turmas/minhas")).status).toBe(401);
  });
});

describe("a aula ocupa a quadra", () => {
  it("turma x turma: mesma quadra, dia e hora -> 409; outra hora ou outra quadra -> 201", async () => {
    expect((await criarTurma()).status).toBe(201);

    const repetida = await criarTurma({ modalidade: "BEACH_TENNIS_KIDS" });
    expect(repetida.status).toBe(409);
    expect(repetida.body.erro.codigo).toBe("HORARIO_INDISPONIVEL");

    expect((await criarTurma({ hora: 20 })).status).toBe(201);
    const outraQuadra = await quadraNoBanco();
    expect((await criarTurma({ quadraId: outraQuadra.id })).status).toBe(201);
  });

  it("turma em cima de reserva futura no mesmo dia da semana e hora -> 409", async () => {
    await inserirReserva(TERCA_19H_2030, TERCA_20H_2030, "CONFIRMADA");

    const res = await criarTurma();
    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("HORARIO_INDISPONIVEL");
    expect(await prisma.turma.count()).toBe(0);
  });

  it("reserva que só encosta meia hora no horário da turma também bloqueia", async () => {
    await inserirReserva("2030-03-12T18:30:00-03:00", "2030-03-12T19:30:00-03:00", "PENDENTE", TERCA_19H_2030);
    expect((await criarTurma()).status).toBe(409);
  });

  it("não bloqueiam: reserva passada, CANCELADA, PENDENTE vencida e reserva na hora vizinha", async () => {
    await inserirReserva("2020-03-10T19:00:00-03:00", "2020-03-10T20:00:00-03:00", "REALIZADA");
    await inserirReserva("2030-03-19T19:00:00-03:00", "2030-03-19T20:00:00-03:00", "CANCELADA");
    // PENDENTE com prazo de pagamento vencido: o service expira antes de inserir a turma.
    await inserirReserva("2030-03-26T19:00:00-03:00", "2030-03-26T20:00:00-03:00", "PENDENTE", "2020-01-01T00:00:00Z");
    await inserirReserva(TERCA_20H_2030, "2030-03-12T21:00:00-03:00", "CONFIRMADA");

    expect((await criarTurma()).status).toBe(201);
  });

  it("reserva no horário de uma aula -> 409; na hora seguinte ou em outro dia -> 201", async () => {
    expect((await criarTurma()).status).toBe(201);

    const noHorario = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: TERCA_19H_2030 });
    expect(noHorario.status).toBe(409);
    expect(noHorario.body.erro.codigo).toBe("HORARIO_INDISPONIVEL");
    expect(noHorario.body.erro.mensagem).toMatch(/turma/);

    const horaSeguinte = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: TERCA_20H_2030 });
    expect(horaSeguinte.status).toBe(201);
    const quarta = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: "2030-03-13T19:00:00-03:00" });
    expect(quarta.status).toBe(201);
  });

  it("a trava está no banco: insert direto de reserva no horário da turma também falha", async () => {
    expect((await criarTurma()).status).toBe(201);
    await expect(inserirReserva(TERCA_19H_2030, TERCA_20H_2030, "CONFIRMADA")).rejects.toThrow(
      /reservas_conflito_com_turma/,
    );
    // CANCELADA não ocupa o horário: pode ser gravada.
    await expect(inserirReserva(TERCA_19H_2030, TERCA_20H_2030, "CANCELADA")).resolves.toBeDefined();
  });

  it("turma e reserva criadas ao mesmo tempo no mesmo horário: só uma é gravada", async () => {
    const respostas = await Promise.all([
      criarTurma(),
      request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: TERCA_19H_2030 }),
    ]);

    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await prisma.turma.count()) + (await prisma.reserva.count())).toBe(1);
  });

  it("várias turmas iguais ao mesmo tempo: só uma é criada", async () => {
    const respostas = await Promise.all(Array.from({ length: 4 }, () => criarTurma()));
    expect(respostas.filter((r) => r.status === 201)).toHaveLength(1);
    expect(respostas.filter((r) => r.status === 409)).toHaveLength(3);
  });
});
