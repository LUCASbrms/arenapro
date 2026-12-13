import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { diaEmSaoPaulo } from "../src/lib/fuso";
import { usuarioDoPapel } from "./helpers/auth";
import { assinaturaNoBanco } from "./helpers/assinaturas";
import { confirmacaoNoBanco, horaCheiaDaqui, quadraNoBanco, turmaNoBanco } from "./helpers/turmas";

// Chamada do professor (RF03): a partir do início da aula, só o professor da turma marca
// PRESENTE ou FALTOU para quem confirmou. Pode corrigir depois. O crédito não volta.
// A aula "que já aconteceu" é a de 2 dias atrás, com as confirmações gravadas direto no banco.

let professor: Awaited<ReturnType<typeof usuarioDoPapel>>;
let turma: { id: number };
let data: string;
let ana: { id: number; header: object; periodoId: number };
let bia: { id: number; header: object; periodoId: number };
const AULA_PASSADA = horaCheiaDaqui(-48);

async function alunoComPlano() {
  const aluno = await usuarioDoPapel("ALUNO");
  const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: new Date(Date.now() - 5 * 24 * 3_600_000) });
  return { id: aluno.usuario.id, header: aluno.header, periodoId: assinatura.periodos[0].id };
}

beforeEach(async () => {
  professor = await usuarioDoPapel("PROFESSOR");
  const quadra = await quadraNoBanco();
  ({ turma, data } = await turmaNoBanco({ quadraId: quadra.id, professorId: professor.usuario.id, aulaEm: AULA_PASSADA }));
  ana = await alunoComPlano();
  bia = await alunoComPlano();
  await confirmacaoNoBanco(turma.id, AULA_PASSADA, ana.id, ana.periodoId);
  await confirmacaoNoBanco(turma.id, AULA_PASSADA, bia.id, bia.periodoId);
});

const url = () => `/turmas/${turma.id}/aulas/${data}/chamada`;

function registrar(header: object, presencas: { alunoId: number; situacao: string }[]) {
  return request(app).patch(url()).set(header).send({ presencas });
}

async function statusDe(alunoId: number) {
  return (await prisma.confirmacao.findFirstOrThrow({ where: { alunoId } })).status;
}

async function aulasUsadas(periodoId: number) {
  return (await prisma.periodoAssinatura.findUniqueOrThrow({ where: { id: periodoId } })).aulasUsadas;
}

describe("PATCH /turmas/:id/aulas/:data/chamada", () => {
  it("o professor da turma marca PRESENTE e FALTOU; quem faltou não recebe o crédito de volta", async () => {
    const res = await registrar(professor.header, [
      { alunoId: ana.id, situacao: "PRESENTE" },
      { alunoId: bia.id, situacao: "FALTOU" },
    ]);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ turmaId: turma.id, data, capacidade: 8 });
    const situacoes = Object.fromEntries(res.body.alunos.map((a: { aluno: { id: number }; status: string }) => [a.aluno.id, a.status]));
    expect(situacoes).toEqual({ [ana.id]: "PRESENTE", [bia.id]: "FALTOU" });
    expect(res.body.alunos[0].chamadaEm).not.toBeNull();
    expect(res.body.alunos[0].aluno.senhaHash).toBeUndefined();
    expect(await aulasUsadas(bia.periodoId)).toBe(1);
    expect(await aulasUsadas(ana.periodoId)).toBe(1);
  });

  it("pode corrigir depois (FALTOU -> PRESENTE) e mandar só parte dos alunos", async () => {
    await registrar(professor.header, [{ alunoId: bia.id, situacao: "FALTOU" }]);
    expect(await statusDe(ana.id)).toBe("CONFIRMADA"); // ainda sem chamada

    const res = await registrar(professor.header, [{ alunoId: bia.id, situacao: "PRESENTE" }]);
    expect(res.status).toBe(200);
    expect(await statusDe(bia.id)).toBe("PRESENTE");
    expect(await aulasUsadas(bia.periodoId)).toBe(1);
  });

  it("outro professor, ADMIN e ALUNO -> 403; sem token -> 401", async () => {
    const outroProfessor = await usuarioDoPapel("PROFESSOR");
    const admin = await usuarioDoPapel("ADMIN");
    const presencas = [{ alunoId: ana.id, situacao: "PRESENTE" }];

    expect((await registrar(outroProfessor.header, presencas)).status).toBe(403);
    expect((await registrar(admin.header, presencas)).status).toBe(403);
    expect((await registrar(ana.header, presencas)).status).toBe(403);
    expect((await request(app).patch(url()).send({ presencas })).status).toBe(401);
    expect(await statusDe(ana.id)).toBe("CONFIRMADA");
  });

  it("aluno que não confirmou (ou desconfirmou) -> 422 e nenhuma marcação é gravada", async () => {
    const caio = await alunoComPlano();
    const res = await registrar(professor.header, [
      { alunoId: ana.id, situacao: "PRESENTE" },
      { alunoId: caio.id, situacao: "FALTOU" },
    ]);
    expect(res.status).toBe(422);
    expect(res.body.erro.codigo).toBe("ALUNO_NAO_CONFIRMADO");
    expect(await statusDe(ana.id)).toBe("CONFIRMADA"); // tudo ou nada

    await prisma.confirmacao.updateMany({ where: { alunoId: bia.id }, data: { status: "DESCONFIRMADA" } });
    expect((await registrar(professor.header, [{ alunoId: bia.id, situacao: "PRESENTE" }])).status).toBe(422);
  });

  it("antes de a aula começar -> 409 AULA_NAO_COMECOU", async () => {
    const quadra = await quadraNoBanco();
    const futura = await turmaNoBanco({ quadraId: quadra.id, professorId: professor.usuario.id, aulaEm: horaCheiaDaqui(3) });
    const caio = await alunoComPlano();
    expect((await request(app).post(`/turmas/${futura.turma.id}/aulas/${futura.data}/confirmacao`).set(caio.header)).status).toBe(201);

    const res = await request(app)
      .patch(`/turmas/${futura.turma.id}/aulas/${futura.data}/chamada`)
      .set(professor.header)
      .send({ presencas: [{ alunoId: caio.id, situacao: "PRESENTE" }] });

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("AULA_NAO_COMECOU");
  });

  it("depois que a aula começou, o aluno não desconfirma mais (o crédito fica gasto)", async () => {
    const res = await request(app).delete(`/turmas/${turma.id}/aulas/${data}/confirmacao`).set(ana.header);
    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("PRAZO_CONFIRMACAO_ENCERRADO");
    expect(await aulasUsadas(ana.periodoId)).toBe(1);
  });

  it.each([
    ["lista vazia", []],
    ["aluno repetido", "repetido"],
    ["situação inválida", [{ alunoId: 1, situacao: "ATRASADO" }]],
  ])("400 com %s", async (_nome, presencas) => {
    const lista = presencas === "repetido"
      ? [{ alunoId: ana.id, situacao: "PRESENTE" }, { alunoId: ana.id, situacao: "FALTOU" }]
      : presencas;
    const res = await request(app).patch(url()).set(professor.header).send({ presencas: lista });
    expect(res.status).toBe(400);
  });
});

describe("GET /turmas/:id/aulas/:data/chamada", () => {
  it("o professor da turma e o ADMIN veem os confirmados, em ordem de nome", async () => {
    const res = await request(app).get(url()).set(professor.header);
    expect(res.status).toBe(200);
    expect(res.body.alunos.map((a: { aluno: { id: number } }) => a.aluno.id).sort()).toEqual([ana.id, bia.id].sort());
    expect(res.body.alunos.every((a: { status: string }) => a.status === "CONFIRMADA")).toBe(true);

    const admin = await usuarioDoPapel("ADMIN");
    expect((await request(app).get(url()).set(admin.header)).status).toBe(200);
  });

  it("outro professor e ALUNO -> 403", async () => {
    const outroProfessor = await usuarioDoPapel("PROFESSOR");
    expect((await request(app).get(url()).set(outroProfessor.header)).status).toBe(403);
    expect((await request(app).get(url()).set(ana.header)).status).toBe(403);
  });

  it("aula em que ninguém confirmou: lista vazia (a aula nem existe no banco)", async () => {
    const semanaQueVem = horaCheiaDaqui(-48 + 7 * 24);
    const res = await request(app).get(`/turmas/${turma.id}/aulas/${diaEmSaoPaulo(semanaQueVem)}/chamada`).set(professor.header);
    expect(res.status).toBe(200);
    expect(res.body.alunos).toEqual([]);
  });
});
