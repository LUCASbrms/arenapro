import request from "supertest";
import app from "../src/app";
import type { CodigoPlano } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";
import { diaEmSaoPaulo } from "../src/lib/fuso";
import { usuarioDoPapel } from "./helpers/auth";
import { assinaturaNoBanco, diasAtras, mesesAtras } from "./helpers/assinaturas";
import { confirmacaoNoBanco, horaCheiaDaqui, quadraNoBanco, turmaNoBanco } from "./helpers/turmas";

// Confirmação de presença (RN04) e consumo dos créditos do plano.
// Sem relógio falso: a turma é criada no dia da semana e na hora em que se quer a aula
// (ex.: "daqui a 3h", com folga para o prazo de 2h; "daqui a 1h", dentro do prazo).
// Os limites exatos (exatamente 2h antes) estão em regrasTurmas.test.ts.

const UMA_HORA = 60 * 60 * 1000;

let professor: Awaited<ReturnType<typeof usuarioDoPapel>>;
let quadra: { id: number };

beforeEach(async () => {
  professor = await usuarioDoPapel("PROFESSOR");
  quadra = await quadraNoBanco();
});

// Aluno com plano vigente (MENSAL_1X = 4 créditos no mês, contratado agora).
async function alunoComPlano(codigo: CodigoPlano = "MENSAL_1X", opcoes: Parameters<typeof assinaturaNoBanco>[2] = {}) {
  const aluno = await usuarioDoPapel("ALUNO");
  const assinatura = await assinaturaNoBanco(aluno.usuario.id, codigo, opcoes);
  return { ...aluno, assinatura, periodoId: assinatura.periodos[0]?.id };
}

// Turma com aula "daqui a n horas" (contadas a partir da próxima hora cheia).
function turmaDaqui(horas: number, extra: Partial<Parameters<typeof turmaNoBanco>[0]> = {}) {
  return turmaNoBanco({ quadraId: quadra.id, professorId: professor.usuario.id, aulaEm: horaCheiaDaqui(horas), ...extra });
}

const urlConfirmacao = (turmaId: number, data: string) => `/turmas/${turmaId}/aulas/${data}/confirmacao`;

function confirmar(header: object, turmaId: number, data: string) {
  return request(app).post(urlConfirmacao(turmaId, data)).set(header);
}

function desconfirmar(header: object, turmaId: number, data: string) {
  return request(app).delete(urlConfirmacao(turmaId, data)).set(header);
}

async function aulasUsadas(periodoId: number) {
  return (await prisma.periodoAssinatura.findUniqueOrThrow({ where: { id: periodoId } })).aulasUsadas;
}

describe("POST /turmas/:id/aulas/:data/confirmacao", () => {
  it("confirma: gasta 1 crédito, ocupa 1 vaga e o saldo aparece no plano", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);

    const res = await confirmar(aluno.header, turma.id, data);

    expect(res.status).toBe(201);
    expect(res.body.saldo).toBe(3);
    expect(res.body.confirmacao).toMatchObject({ turmaId: turma.id, data, status: "CONFIRMADA", periodoId: aluno.periodoId });
    expect(await aulasUsadas(aluno.periodoId)).toBe(1);

    const planos = await request(app).get("/assinaturas/minhas").set(aluno.header);
    expect(planos.body[0].periodoAtual).toMatchObject({ aulasUsadas: 1, saldo: 3 });

    const aulas = await request(app).get(`/turmas/${turma.id}/aulas`).set(aluno.header);
    expect(aulas.status).toBe(200);
    expect(aulas.body).toHaveLength(4);
    expect(aulas.body[0]).toMatchObject({ data, capacidade: 8, vagasRestantes: 7, euConfirmei: true, confirmacaoAberta: true });
    expect(aulas.body[1]).toMatchObject({ vagasRestantes: 8, euConfirmei: false });
  });

  it("sem token -> 401; PROFESSOR e ADMIN não confirmam -> 403", async () => {
    const { turma, data } = await turmaDaqui(3);
    expect((await request(app).post(urlConfirmacao(turma.id, data))).status).toBe(401);
    expect((await confirmar(professor.header, turma.id, data)).status).toBe(403);
    const admin = await usuarioDoPapel("ADMIN");
    expect((await confirmar(admin.header, turma.id, data)).status).toBe(403);
  });

  it("turma inexistente -> 404; dia sem aula ou antes de a turma existir -> 422; data inválida -> 400", async () => {
    const aluno = await alunoComPlano();
    const aulaEm = horaCheiaDaqui(3);
    const { turma, data } = await turmaDaqui(3, { vigenteDesde: new Date(aulaEm.getTime() - 24 * UMA_HORA) });

    expect((await confirmar(aluno.header, turma.id + 1000, data)).body.erro.codigo).toBe("TURMA_NAO_ENCONTRADA");

    const diaSeguinte = diaEmSaoPaulo(new Date(aulaEm.getTime() + 24 * UMA_HORA));
    const outroDia = await confirmar(aluno.header, turma.id, diaSeguinte);
    expect(outroDia.status).toBe(422);
    expect(outroDia.body.erro.codigo).toBe("AULA_INEXISTENTE");

    // Mesma turma, uma semana antes: a turma ainda não existia.
    const dataPassada = diaEmSaoPaulo(new Date(aulaEm.getTime() - 7 * 24 * UMA_HORA));
    expect((await confirmar(aluno.header, turma.id, dataPassada)).body.erro.codigo).toBe("AULA_INEXISTENTE");

    expect((await confirmar(aluno.header, turma.id, "15-12-2030")).status).toBe(400);
  });

  it("dentro das 2h antes da aula -> 409 PRAZO_CONFIRMACAO_ENCERRADO e nada é gasto", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(1); // começa em no máximo 2h

    const res = await confirmar(aluno.header, turma.id, data);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("PRAZO_CONFIRMACAO_ENCERRADO");
    expect(await aulasUsadas(aluno.periodoId)).toBe(0);
  });

  it("sem plano, ou com plano vencido -> 422 SEM_PLANO_ATIVO", async () => {
    const { turma, data } = await turmaDaqui(3);
    const semPlano = await usuarioDoPapel("ALUNO");
    const res = await confirmar(semPlano.header, turma.id, data);
    expect(res.status).toBe(422);
    expect(res.body.erro.codigo).toBe("SEM_PLANO_ATIVO");

    // AVULSO de 30 dias contratado há 31: ainda ATIVA no banco (o job não passou), mas vencida.
    const vencido = await alunoComPlano("AVULSO", { inicio: diasAtras(31) });
    expect((await confirmar(vencido.header, turma.id, data)).body.erro.codigo).toBe("SEM_PLANO_ATIVO");
  });

  it("sem crédito no período -> 409 SEM_CREDITO e nada fica gravado", async () => {
    const aluno = await alunoComPlano("AVULSO"); // 1 crédito
    await prisma.periodoAssinatura.update({ where: { id: aluno.periodoId }, data: { aulasUsadas: 1 } });
    const { turma, data } = await turmaDaqui(3);

    const res = await confirmar(aluno.header, turma.id, data);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("SEM_CREDITO");
    expect(await prisma.confirmacao.count()).toBe(0);
    expect(await prisma.aula.count()).toBe(0); // a aula criada na transação foi desfeita
  });

  it("aula que começa depois do fim do período atual -> 422 AULA_FORA_DO_PERIODO (pacote e mensal)", async () => {
    const { turma, data } = await turmaDaqui(4); // entre 4h e 5h daqui

    // Avulso cuja validade de 30 dias acaba daqui a ~3h.
    const pacote = await alunoComPlano("AVULSO", { inicio: new Date(Date.now() - 30 * 24 * UMA_HORA + 3 * UMA_HORA) });
    const res = await confirmar(pacote.header, turma.id, data);
    expect(res.status).toBe(422);
    expect(res.body.erro.codigo).toBe("AULA_FORA_DO_PERIODO");

    // Mensal cujo mês atual acaba daqui a ~3h: o crédito deste mês não paga a aula do mês seguinte.
    const mensal = await alunoComPlano("MENSAL_1X", { inicio: mesesAtras(1, -3 / 24) });
    expect((await confirmar(mensal.header, turma.id, data)).body.erro.codigo).toBe("AULA_FORA_DO_PERIODO");
    expect(await aulasUsadas(mensal.periodoId)).toBe(0);
  });

  it("inadimplente confirma (sem bloqueio): o mês novo é criado PENDENTE e o crédito sai dele", async () => {
    // Mês 2 começou há 10 dias, não foi pago e o job ainda não criou a linha.
    const aluno = await alunoComPlano("MENSAL_1X", { inicio: mesesAtras(1, 10) });
    const { turma, data } = await turmaDaqui(3);

    const res = await confirmar(aluno.header, turma.id, data);

    expect(res.status).toBe(201);
    const mes2 = await prisma.periodoAssinatura.findFirstOrThrow({ where: { assinaturaId: aluno.assinatura.id, numero: 2 } });
    expect(mes2).toMatchObject({ status: "PENDENTE", aulasUsadas: 1 });
    expect(res.body.confirmacao.periodoId).toBe(mes2.id);
    expect(await aulasUsadas(aluno.periodoId)).toBe(0); // o mês 1 já acabou e não é tocado
  });

  it("confirmar duas vezes a mesma aula -> 409 JA_CONFIRMADO", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);
    expect((await confirmar(aluno.header, turma.id, data)).status).toBe(201);

    const res = await confirmar(aluno.header, turma.id, data);
    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("JA_CONFIRMADO");
    expect(await aulasUsadas(aluno.periodoId)).toBe(1);
  });

  it("capacidade cheia: 8 confirmados e o 9º recebe 409 AULA_LOTADA (sem gastar crédito)", async () => {
    const { turma, data } = await turmaDaqui(3);
    for (let i = 0; i < 8; i += 1) {
      const aluno = await alunoComPlano();
      expect((await confirmar(aluno.header, turma.id, data)).status).toBe(201);
    }

    const nono = await alunoComPlano();
    const res = await confirmar(nono.header, turma.id, data);
    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("AULA_LOTADA");
    expect(await aulasUsadas(nono.periodoId)).toBe(0);
  });

  it("BEACH_TENNIS_KIDS: 6 confirmados e o 7º recebe 409", async () => {
    const { turma, data } = await turmaDaqui(3, { modalidade: "BEACH_TENNIS_KIDS" });
    for (let i = 0; i < 6; i += 1) {
      expect((await confirmar((await alunoComPlano()).header, turma.id, data)).status).toBe(201);
    }
    expect((await confirmar((await alunoComPlano()).header, turma.id, data)).body.erro.codigo).toBe("AULA_LOTADA");
  });
});

describe("DELETE /turmas/:id/aulas/:data/confirmacao (desconfirmar)", () => {
  it("devolve o crédito e libera a vaga; dá para confirmar de novo (o histórico fica)", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);
    await confirmar(aluno.header, turma.id, data);

    const res = await desconfirmar(aluno.header, turma.id, data);

    expect(res.status).toBe(200);
    expect(res.body.saldo).toBe(4);
    expect(res.body.confirmacao.status).toBe("DESCONFIRMADA");
    expect(res.body.confirmacao.desconfirmadaEm).not.toBeNull();
    expect(await aulasUsadas(aluno.periodoId)).toBe(0);
    const aulas = await request(app).get(`/turmas/${turma.id}/aulas`).set(aluno.header);
    expect(aulas.body[0]).toMatchObject({ vagasRestantes: 8, euConfirmei: false });

    expect((await confirmar(aluno.header, turma.id, data)).status).toBe(201);
    expect(await prisma.confirmacao.count()).toBe(2);
    expect(await aulasUsadas(aluno.periodoId)).toBe(1);
  });

  it("desconfirmar duas vezes, ou sem ter confirmado -> 409 NAO_CONFIRMADO", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);
    expect((await desconfirmar(aluno.header, turma.id, data)).body.erro.codigo).toBe("NAO_CONFIRMADO");

    await confirmar(aluno.header, turma.id, data);
    expect((await desconfirmar(aluno.header, turma.id, data)).status).toBe(200);
    const res = await desconfirmar(aluno.header, turma.id, data);
    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("NAO_CONFIRMADO");
    expect(await aulasUsadas(aluno.periodoId)).toBe(0); // o crédito não volta duas vezes
  });

  it("só mexe na confirmação do próprio aluno", async () => {
    const ana = await alunoComPlano();
    const bia = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);
    await confirmar(ana.header, turma.id, data);

    expect((await desconfirmar(bia.header, turma.id, data)).body.erro.codigo).toBe("NAO_CONFIRMADO");
    expect(await aulasUsadas(ana.periodoId)).toBe(1);
  });

  it("dentro das 2h antes da aula -> 409 e o crédito continua gasto", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(1);
    await confirmacaoNoBanco(turma.id, horaCheiaDaqui(1), aluno.usuario.id, aluno.periodoId);

    const res = await desconfirmar(aluno.header, turma.id, data);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("PRAZO_CONFIRMACAO_ENCERRADO");
    expect(await aulasUsadas(aluno.periodoId)).toBe(1);
  });
});

describe("concorrência", () => {
  it("última vaga disputada por dois alunos ao mesmo tempo: uma passa e a outra recebe 409", async () => {
    const { turma, data } = await turmaDaqui(3);
    for (let i = 0; i < 7; i += 1) {
      await confirmar((await alunoComPlano()).header, turma.id, data);
    }
    const ana = await alunoComPlano();
    const bia = await alunoComPlano();

    const respostas = await Promise.all([confirmar(ana.header, turma.id, data), confirmar(bia.header, turma.id, data)]);

    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respostas.find((r) => r.status === 409)!.body.erro.codigo).toBe("AULA_LOTADA");
    expect(await prisma.confirmacao.count({ where: { status: "CONFIRMADA" } })).toBe(8);
    // Só quem conseguiu a vaga gastou crédito.
    expect((await aulasUsadas(ana.periodoId)) + (await aulasUsadas(bia.periodoId))).toBe(1);
  });

  it("último crédito gasto em duas aulas ao mesmo tempo: só uma é confirmada", async () => {
    const aluno = await alunoComPlano("AVULSO"); // 1 crédito
    const outraQuadra = await quadraNoBanco();
    const primeira = await turmaDaqui(3);
    const segunda = await turmaDaqui(3, { quadraId: outraQuadra.id });

    const respostas = await Promise.all([
      confirmar(aluno.header, primeira.turma.id, primeira.data),
      confirmar(aluno.header, segunda.turma.id, segunda.data),
    ]);

    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respostas.find((r) => r.status === 409)!.body.erro.codigo).toBe("SEM_CREDITO");
    expect(await aulasUsadas(aluno.periodoId)).toBe(1);
    expect(await prisma.confirmacao.count()).toBe(1);
  });

  it("clique duplo (3 pedidos iguais ao mesmo tempo): 1 confirmação e 1 crédito gasto", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);

    const respostas = await Promise.all(Array.from({ length: 3 }, () => confirmar(aluno.header, turma.id, data)));

    expect(respostas.filter((r) => r.status === 201)).toHaveLength(1);
    expect(respostas.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await prisma.confirmacao.count()).toBe(1);
    expect(await prisma.aula.count()).toBe(1);
    expect(await aulasUsadas(aluno.periodoId)).toBe(1);
  });

  it("desconfirmar duas vezes ao mesmo tempo: o crédito volta uma vez só", async () => {
    const aluno = await alunoComPlano();
    const { turma, data } = await turmaDaqui(3);
    await confirmar(aluno.header, turma.id, data);

    const respostas = await Promise.all([desconfirmar(aluno.header, turma.id, data), desconfirmar(aluno.header, turma.id, data)]);

    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await aulasUsadas(aluno.periodoId)).toBe(0);
  });
});
