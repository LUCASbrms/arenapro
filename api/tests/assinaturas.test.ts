import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { gateway } from "../src/modules/pagamentos/gateway";
import { renovarAssinaturas } from "../src/modules/assinaturas/assinaturas.service";
import { adicionarMeses, fimDoPeriodo, inicioDoPeriodo } from "../src/modules/assinaturas/vigencia";
import { vencimentoDoPeriodo } from "../src/modules/assinaturas/inadimplencia";
import { headerDoPapel, usuarioDoPapel } from "./helpers/auth";
import { assinaturaNoBanco, diasAtras, mesesAtras } from "./helpers/assinaturas";

// Testes de planos de aula: contratar, ver, pagar o mês, cancelar, job e relatório RF05.
// Sem relógio falso: os cenários no passado são gravados direto no banco (helpers/assinaturas).

const UM_DIA = 24 * 60 * 60 * 1000;

let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
let planoId: Record<string, number>;

beforeAll(async () => {
  const planos = await prisma.plano.findMany();
  planoId = Object.fromEntries(planos.map((p) => [p.codigo, p.id]));
});

beforeEach(async () => {
  aluno = await usuarioDoPapel("ALUNO");
});

afterEach(() => {
  jest.restoreAllMocks(); // desfaz os jest.spyOn do gateway
});

function contratar(codigo: string, header = aluno.header) {
  return request(app).post("/assinaturas").set(header).send({ planoId: planoId[codigo] });
}

function pagar(id: number, header = aluno.header) {
  return request(app).post(`/assinaturas/${id}/pagar`).set(header);
}

function cancelar(id: number, header = aluno.header) {
  return request(app).patch(`/assinaturas/${id}/cancelar`).set(header);
}

function recusarCobranca() {
  return jest
    .spyOn(gateway, "cobrar")
    .mockResolvedValue({ aprovado: false, transacaoId: null, motivo: "cartão recusado (teste)" });
}

describe("POST /assinaturas (contratar e pagar num passo só)", () => {
  it("mensal: ATIVA, renova, 1º mês PAGO com 4 aulas e o pagamento ligado ao período", async () => {
    const res = await contratar("MENSAL_1X");

    expect(res.status).toBe(201);
    const { assinatura, pagamento } = res.body;
    expect(assinatura).toMatchObject({
      status: "ATIVA",
      plano: { codigo: "MENSAL_1X", tipo: "MENSAL" },
      valor: "120.00",
      aulasPorPeriodo: 4,
      terminaEm: null,
      canceladaEm: null,
      renovaAutomaticamente: true,
      periodoAtual: { numero: 1, aulasIncluidas: 4, aulasUsadas: 0, saldo: 4, status: "PAGO", valor: "120.00" },
      financeiro: { situacao: "EM_DIA", mesesEmAberto: 0, valorEmAberto: "0.00", vencimentoEmAberto: null },
    });
    // O mês 1 vai até o mesmo dia e hora do mês seguinte.
    const inicio = new Date(assinatura.inicio);
    expect(new Date(assinatura.periodoAtual.fim)).toEqual(adicionarMeses(inicio, 1));
    expect(pagamento).toMatchObject({
      reservaId: null,
      periodoId: assinatura.periodoAtual.id,
      valor: "120.00",
      status: "PAGO",
      gateway: "SIMULADO",
    });
    expect(pagamento.transacaoId).toMatch(/^sim_/);
  });

  it("avulso: 1 aula, validade de exatamente 30 dias, não renova", async () => {
    const res = await contratar("AVULSO");

    expect(res.status).toBe(201);
    const { assinatura } = res.body;
    const inicio = new Date(assinatura.inicio).getTime();
    expect(new Date(assinatura.terminaEm).getTime()).toBe(inicio + 30 * UM_DIA);
    expect(assinatura.periodoAtual).toMatchObject({ numero: 1, saldo: 1, fim: assinatura.terminaEm });
    expect(assinatura).toMatchObject({ valor: "40.00", renovaAutomaticamente: false, financeiro: null });
  });

  it("pacote de 10 aulas: validade de exatamente 60 dias, R$ 350,00", async () => {
    const res = await contratar("PACOTE_10");

    expect(res.status).toBe(201);
    const { assinatura, pagamento } = res.body;
    expect(new Date(assinatura.terminaEm).getTime()).toBe(new Date(assinatura.inicio).getTime() + 60 * UM_DIA);
    expect(assinatura.periodoAtual.saldo).toBe(10);
    expect(pagamento.valor).toBe("350.00");
  });

  it("só ALUNO contrata: ADMIN e PROFESSOR -> 403; sem token -> 401", async () => {
    expect((await contratar("AVULSO", await headerDoPapel("ADMIN"))).status).toBe(403);
    expect((await contratar("AVULSO", await headerDoPapel("PROFESSOR"))).status).toBe(403);
    expect((await request(app).post("/assinaturas").send({ planoId: planoId.AVULSO })).status).toBe(401);
  });

  it("plano inexistente -> 404; body inválido ou com campo extra -> 400", async () => {
    const inexistente = await request(app).post("/assinaturas").set(aluno.header).send({ planoId: 999999 });
    expect(inexistente.status).toBe(404);
    expect(inexistente.body.erro.codigo).toBe("PLANO_NAO_ENCONTRADO");

    const texto = await request(app).post("/assinaturas").set(aluno.header).send({ planoId: "1" });
    expect(texto.status).toBe(400);

    const comValor = await request(app)
      .post("/assinaturas")
      .set(aluno.header)
      .send({ planoId: planoId.AVULSO, valor: "1.00" });
    expect(comValor.status).toBe(400);
  });

  it("plano inativo -> 404", async () => {
    await prisma.plano.update({ where: { id: planoId.AVULSO }, data: { ativo: false } });
    try {
      expect((await contratar("AVULSO")).status).toBe(404);
    } finally {
      // O catálogo não é limpo entre os testes: desfaz a alteração.
      await prisma.plano.update({ where: { id: planoId.AVULSO }, data: { ativo: true } });
    }
  });

  it("com um plano ativo, não contrata outro (409) e nem chega a cobrar", async () => {
    expect((await contratar("MENSAL_1X")).status).toBe(201);
    const cobrar = jest.spyOn(gateway, "cobrar");

    const res = await contratar("PACOTE_10");

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("PLANO_JA_ATIVO");
    expect(cobrar).not.toHaveBeenCalled();
  });

  it("contratar duas vezes ao mesmo tempo: uma 201, outra 409, uma cobrança só", async () => {
    const cobrar = jest.spyOn(gateway, "cobrar"); // sem mock: espiona e deixa aprovar

    const respostas = await Promise.all([contratar("MENSAL_1X"), contratar("MENSAL_2X")]);

    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.assinatura.count({ where: { alunoId: aluno.usuario.id } })).toBe(1);
    expect(await prisma.pagamento.count()).toBe(1);
    expect(cobrar).toHaveBeenCalledTimes(1);
  });

  it("gateway recusou: 402 e nada fica gravado; depois dá para contratar de novo", async () => {
    recusarCobranca();

    const res = await contratar("MENSAL_1X");

    expect(res.status).toBe(402);
    expect(res.body.erro.codigo).toBe("PAGAMENTO_RECUSADO");
    expect(await prisma.assinatura.count()).toBe(0);
    expect(await prisma.pagamento.count()).toBe(0);

    jest.restoreAllMocks();
    expect((await contratar("MENSAL_1X")).status).toBe(201);
  });

  it("plano vencido que o job ainda não encerrou não impede contratar outro", async () => {
    const antigo = await assinaturaNoBanco(aluno.usuario.id, "AVULSO", { inicio: diasAtras(31) });
    expect(antigo.status).toBe("ATIVA"); // vencido há 1 dia, mas ainda sem a faxina do job

    const res = await contratar("PACOTE_10");

    expect(res.status).toBe(201);
    expect((await prisma.assinatura.findUniqueOrThrow({ where: { id: antigo.id } })).status).toBe("ENCERRADA");
  });
});

describe("GET /assinaturas/minhas", () => {
  it("lista só as do aluno, mais recente primeiro; a vencida aparece ENCERRADA, sem saldo", async () => {
    const vencida = await assinaturaNoBanco(aluno.usuario.id, "AVULSO", { inicio: diasAtras(40) });
    await prisma.assinatura.update({ where: { id: vencida.id }, data: { status: "ENCERRADA" } });
    const atual = await assinaturaNoBanco(aluno.usuario.id, "PACOTE_10", { inicio: diasAtras(2) });
    const outro = await usuarioDoPapel("ALUNO");
    await assinaturaNoBanco(outro.usuario.id, "MENSAL_1X");

    const res = await request(app).get("/assinaturas/minhas").set(aluno.header);

    expect(res.status).toBe(200);
    expect(res.body.map((a: { id: number }) => a.id)).toEqual([atual.id, vencida.id]);
    expect(res.body[0]).toMatchObject({ status: "ATIVA", periodoAtual: { saldo: 10 } });
    expect(res.body[1]).toMatchObject({ status: "ENCERRADA", periodoAtual: null });
  });

  it("vencida que o job ainda não encerrou já aparece ENCERRADA (GET não grava)", async () => {
    const vencida = await assinaturaNoBanco(aluno.usuario.id, "AVULSO", { inicio: diasAtras(31) });

    const res = await request(app).get("/assinaturas/minhas").set(aluno.header);

    expect(res.body[0]).toMatchObject({ status: "ENCERRADA", periodoAtual: null });
    expect((await prisma.assinatura.findUniqueOrThrow({ where: { id: vencida.id } })).status).toBe("ATIVA");
  });

  it("mês novo que o job ainda não criou: período atual calculado (id null) e 1 mês em aberto", async () => {
    // Mês 2 começou há 1 dia: dentro da tolerância de 5 dias.
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(1, 1) });

    const res = await request(app).get("/assinaturas/minhas").set(aluno.header);

    expect(res.body[0]).toMatchObject({
      status: "ATIVA",
      periodoAtual: { id: null, numero: 2, status: "PENDENTE", saldo: 4 }, // sem bloqueio: os créditos valem
      financeiro: { situacao: "EM_DIA", mesesEmAberto: 1, valorEmAberto: "120.00" },
    });
    expect(new Date(res.body[0].periodoAtual.inicio)).toEqual(inicioDoPeriodo(assinatura.inicio, 2));
    expect(await prisma.periodoAssinatura.count()).toBe(1);
  });

  it("ADMIN não tem planos de aluno: 403", async () => {
    expect((await request(app).get("/assinaturas/minhas").set(await headerDoPapel("ADMIN"))).status).toBe(403);
  });
});

describe("POST /assinaturas/:id/pagar (mensalidade)", () => {
  it("paga o mês em aberto que o job ainda não criou: o período nasce e fica PAGO", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_2X", { inicio: mesesAtras(1, 10) });

    const res = await pagar(assinatura.id);

    expect(res.status).toBe(201);
    expect(res.body.periodo).toMatchObject({ numero: 2, status: "PAGO", valor: "200.00", saldo: 8 });
    expect(res.body.pagamento).toMatchObject({ periodoId: res.body.periodo.id, reservaId: null, status: "PAGO" });

    const minhas = await request(app).get("/assinaturas/minhas").set(aluno.header);
    expect(minhas.body[0].financeiro).toMatchObject({ situacao: "EM_DIA", mesesEmAberto: 0 });
  });

  it("dois meses em aberto: paga sempre o mais antigo; sem nada em aberto -> 409", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(2, 1) });

    expect((await pagar(assinatura.id)).body.periodo.numero).toBe(2);
    expect((await pagar(assinatura.id)).body.periodo.numero).toBe(3);
    const nada = await pagar(assinatura.id);
    expect(nada.status).toBe(409);
    expect(nada.body.erro.codigo).toBe("NADA_A_PAGAR");
  });

  it("em dia ou pacote: nada a pagar (409)", async () => {
    const mensal = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X");
    expect((await pagar(mensal.id)).body.erro.codigo).toBe("NADA_A_PAGAR");

    const outro = await usuarioDoPapel("ALUNO");
    const pacote = await assinaturaNoBanco(outro.usuario.id, "PACOTE_10");
    expect((await pagar(pacote.id, outro.header)).body.erro.codigo).toBe("NADA_A_PAGAR");
  });

  it("só o dono paga (outro aluno e ADMIN -> 403); inexistente -> 404", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(1, 1) });

    expect((await pagar(assinatura.id, await headerDoPapel("ALUNO"))).status).toBe(403);
    expect((await pagar(assinatura.id, await headerDoPapel("ADMIN"))).status).toBe(403);
    expect((await pagar(999999)).status).toBe(404);
  });

  it("assinatura vencida: 409 e o status é corrigido para ENCERRADA", async () => {
    const vencida = await assinaturaNoBanco(aluno.usuario.id, "AVULSO", { inicio: diasAtras(31) });

    const res = await pagar(vencida.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("ASSINATURA_ENCERRADA");
    expect((await prisma.assinatura.findUniqueOrThrow({ where: { id: vencida.id } })).status).toBe("ENCERRADA");
  });

  it("gateway recusou: 402, tentativa CANCELADO no histórico e o mês continua PENDENTE", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(1, 1), criados: 2 });
    recusarCobranca();

    const res = await pagar(assinatura.id);

    expect(res.status).toBe(402);
    const mes2 = await prisma.periodoAssinatura.findFirstOrThrow({
      where: { assinaturaId: assinatura.id, numero: 2 },
      include: { pagamentos: true },
    });
    expect(mes2.status).toBe("PENDENTE");
    expect(mes2.pagamentos.map((p) => p.status)).toEqual(["CANCELADO"]);
  });

  it("pagar o mesmo mês duas vezes ao mesmo tempo: uma 201, outra 409", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(1, 1) });

    const respostas = await Promise.all([pagar(assinatura.id), pagar(assinatura.id)]);

    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.pagamento.count({ where: { status: "PAGO" } })).toBe(1);
  });
});

describe("PATCH /assinaturas/:id/cancelar", () => {
  it("mensal em dia: deixa de renovar e vale até o fim do mês atual, sem reembolso", async () => {
    const contratado = (await contratar("MENSAL_1X")).body;

    const res = await cancelar(contratado.assinatura.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ATIVA", renovaAutomaticamente: false });
    expect(res.body.terminaEm).toBe(contratado.assinatura.periodoAtual.fim);
    expect(res.body.canceladaEm).toEqual(expect.any(String));
    expect((await prisma.pagamento.findFirstOrThrow()).status).toBe("PAGO"); // sem estorno

    // Continua sendo o plano ativo até o fim: não dá para contratar outro, nem cancelar de novo.
    expect((await contratar("PACOTE_10")).status).toBe(409);
    expect((await cancelar(contratado.assinatura.id)).body.erro.codigo).toBe("ASSINATURA_JA_CANCELADA");
  });

  it("com mês em aberto -> 409 MENSALIDADE_EM_ABERTO (mesmo dentro da tolerância)", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(1, 1) });

    const res = await cancelar(assinatura.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("MENSALIDADE_EM_ABERTO");
    expect((await prisma.assinatura.findUniqueOrThrow({ where: { id: assinatura.id } })).terminaEm).toBeNull();
  });

  it("pacote e avulso não são canceláveis (409)", async () => {
    const pacote = await assinaturaNoBanco(aluno.usuario.id, "PACOTE_10");

    const res = await cancelar(pacote.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("PLANO_NAO_CANCELAVEL");
  });

  it("ADMIN pode cancelar; outro aluno não (403)", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X");

    expect((await cancelar(assinatura.id, await headerDoPapel("ALUNO"))).status).toBe(403);
    expect((await cancelar(assinatura.id, await headerDoPapel("ADMIN"))).status).toBe(200);
  });

  it("depois do mês 2 pago, termina no fim do mês 2", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(1, 1), pagos: 2 });

    const res = await cancelar(assinatura.id);

    expect(new Date(res.body.terminaEm)).toEqual(fimDoPeriodo(assinatura.inicio, 2));
  });
});

describe("renovarAssinaturas (job)", () => {
  it("cria os meses que faltam como PENDENTE; rodar de novo não duplica", async () => {
    const assinatura = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: mesesAtras(2, 1) });

    expect(await renovarAssinaturas()).toBe(2);
    expect(await renovarAssinaturas()).toBe(0);

    const periodos = await prisma.periodoAssinatura.findMany({
      where: { assinaturaId: assinatura.id },
      orderBy: { numero: "asc" },
    });
    expect(periodos.map((p) => [p.numero, p.status])).toEqual([
      [1, "PAGO"],
      [2, "PENDENTE"],
      [3, "PENDENTE"],
    ]);
    const mes3 = periodos[2];
    expect(mes3.inicio).toEqual(inicioDoPeriodo(assinatura.inicio, 3));
    expect(mes3.fim).toEqual(fimDoPeriodo(assinatura.inicio, 3));
    expect(mes3.venceEm).toEqual(vencimentoDoPeriodo(mes3.inicio));
    expect(mes3).toMatchObject({ aulasIncluidas: 4, aulasUsadas: 0 });
  });

  it("encerra as vencidas (pacote e mensal cancelado) e não mexe nas vigentes", async () => {
    const pacoteVencido = await assinaturaNoBanco(aluno.usuario.id, "PACOTE_10", { inicio: diasAtras(61) });
    const outro = await usuarioDoPapel("ALUNO");
    const canceladoVencido = await assinaturaNoBanco(outro.usuario.id, "MENSAL_1X", {
      inicio: mesesAtras(1, 1),
      terminaEm: diasAtras(1),
    });
    const terceiro = await usuarioDoPapel("ALUNO");
    const vigente = await assinaturaNoBanco(terceiro.usuario.id, "PACOTE_10");

    expect(await renovarAssinaturas()).toBe(2);

    const status = async (id: number) => (await prisma.assinatura.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(pacoteVencido.id)).toBe("ENCERRADA");
    expect(await status(canceladoVencido.id)).toBe("ENCERRADA");
    expect(await status(vigente.id)).toBe("ATIVA");
    // O mensal cancelado não ganhou mês novo depois do fim.
    expect(await prisma.periodoAssinatura.count({ where: { assinaturaId: canceladoVencido.id } })).toBe(1);
  });
});

describe("GET /relatorios/inadimplentes (RF05)", () => {
  function relatorio(header: Record<string, string>) {
    return request(app).get("/relatorios/inadimplentes").set(header);
  }

  it("só ADMIN: sem token -> 401; ALUNO e PROFESSOR -> 403", async () => {
    expect((await request(app).get("/relatorios/inadimplentes")).status).toBe(401);
    expect((await relatorio(aluno.header)).status).toBe(403);
    expect((await relatorio(await headerDoPapel("PROFESSOR"))).status).toBe(403);
  });

  it("lista só quem passou da tolerância, do atraso mais antigo para o mais novo, sem senha", async () => {
    const criarAluno = async (nome: string) =>
      prisma.usuario.create({
        data: { nome, email: `${nome.toLowerCase()}@teste.dev`, senhaHash: "hash-ficticio", papel: "ALUNO" },
      });
    const bia = await criarAluno("Bia"); // 1 mês vencido há uns 5 dias
    const ana = await criarAluno("Ana"); // 2 meses em aberto (atraso mais antigo)
    const caio = await criarAluno("Caio"); // mês em aberto, mas dentro da tolerância
    const davi = await criarAluno("Davi"); // em dia
    const eva = await criarAluno("Eva"); // pacote: nunca deve
    const fabio = await criarAluno("Fabio"); // pagou o mês atrasado

    await assinaturaNoBanco(bia.id, "MENSAL_1X", { inicio: mesesAtras(1, 10) });
    const deAna = await assinaturaNoBanco(ana.id, "MENSAL_2X", { inicio: mesesAtras(2, 10), criados: 3 });
    await assinaturaNoBanco(caio.id, "MENSAL_1X", { inicio: mesesAtras(1, 1) });
    await assinaturaNoBanco(davi.id, "MENSAL_1X", { inicio: diasAtras(10) });
    await assinaturaNoBanco(eva.id, "PACOTE_10", { inicio: diasAtras(10) });
    await assinaturaNoBanco(fabio.id, "MENSAL_1X", { inicio: mesesAtras(1, 10), pagos: 2 });

    const res = await relatorio(await headerDoPapel("ADMIN"));

    expect(res.status).toBe(200);
    expect(res.body.map((l: { cliente: { nome: string } }) => l.cliente.nome)).toEqual(["Ana", "Bia"]);
    expect(res.body[0]).toEqual({
      cliente: { id: ana.id, nome: "Ana", email: "ana@teste.dev" },
      assinaturaId: deAna.id,
      plano: { codigo: "MENSAL_2X", nome: "Mensal 2x por semana" },
      mesesEmAberto: 2,
      valorEmAberto: "400.00",
      vencidoDesde: vencimentoDoPeriodo(inicioDoPeriodo(deAna.inicio, 2)).toISOString(),
    });
    expect(res.body[1]).toMatchObject({ mesesEmAberto: 1, valorEmAberto: "120.00" });
    expect(JSON.stringify(res.body)).not.toContain("senha");
  });
});
