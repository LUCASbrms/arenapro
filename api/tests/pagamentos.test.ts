import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { gateway } from "../src/modules/pagamentos/gateway";
import { expirarReservasVencidas, travarReserva } from "../src/modules/reservas/reservas.service";
import { iniciarJobDeExpiracao } from "../src/jobs/expirarReservas";
import { usuarioDoPapel } from "./helpers/auth";

// Testes de pagamento simulado e expiração de reservas.
// Sem relógio falso: para simular "o prazo passou", o teste grava expiraEm no passado.

const INICIO = "2030-03-10T19:00:00-03:00";
const FIM = "2030-03-10T20:00:00-03:00";
const PASSADO = new Date("2020-01-01T00:00:00Z");

let quadra: { id: number };
let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
beforeEach(async () => {
  quadra = await prisma.quadra.create({ data: { nome: "Quadra Teste", modalidades: ["VOLEI"] } });
  aluno = await usuarioDoPapel("ALUNO");
});

afterEach(() => {
  jest.restoreAllMocks(); // desfaz os jest.spyOn do gateway
});

// Reserva criada direto no banco (cenário), por padrão PENDENTE e dentro do prazo.
// "inicio" opcional: os testes de reembolso precisam de um início relativo a agora.
function criarReserva(
  dados: { status?: "PENDENTE" | "CONFIRMADA" | "CANCELADA" | "EXPIRADA"; expiraEm?: Date; inicio?: Date } = {},
) {
  const inicio = dados.inicio ?? new Date(INICIO);
  return prisma.reserva.create({
    data: {
      quadraId: quadra.id,
      clienteId: aluno.usuario.id,
      inicio,
      fim: dados.inicio ? new Date(inicio.getTime() + 60 * 60 * 1000) : new Date(FIM),
      valor: "100.00",
      expiraEm: dados.expiraEm ?? inicio,
      status: dados.status ?? "PENDENTE",
    },
  });
}

function pagar(reservaId: number, header = aluno.header) {
  return request(app).post("/pagamentos").set(header).send({ reservaId });
}

async function estadoNoBanco(reservaId: number) {
  const reserva = await prisma.reserva.findUniqueOrThrow({ where: { id: reservaId } });
  const pagamentos = await prisma.pagamento.findMany({ where: { reservaId } });
  return { status: reserva.status, pagamentos: pagamentos.map((p) => p.status) };
}

describe("POST /pagamentos", () => {
  it("paga a própria reserva: Pagamento PAGO e reserva CONFIRMADA (RN05)", async () => {
    const reserva = await criarReserva();

    const res = await pagar(reserva.id);

    expect(res.status).toBe(201);
    expect(res.body.pagamento).toMatchObject({
      reservaId: reserva.id,
      valor: "100.00", // valor da reserva
      status: "PAGO",
      gateway: "SIMULADO",
      valorReembolsado: null, // só muda ao cancelar a reserva
    });
    expect(res.body.pagamento.transacaoId).toMatch(/^sim_/);
    expect(res.body.pagamento.pagoEm).toEqual(expect.any(String));
    expect(res.body.reserva.status).toBe("CONFIRMADA");
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "CONFIRMADA", pagamentos: ["PAGO"] });
  });

  it("fluxo completo pela API: reservar e pagar", async () => {
    const criada = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: INICIO });

    const res = await pagar(criada.body.id);

    expect(res.status).toBe(201);
    expect(res.body.reserva.status).toBe("CONFIRMADA");
  });

  it("retorna 403 ao pagar reserva de outra pessoa (nem ADMIN paga pelo cliente)", async () => {
    const reserva = await criarReserva();

    for (const papel of ["ALUNO", "ADMIN"] as const) {
      const outro = await usuarioDoPapel(papel);
      const res = await pagar(reserva.id, outro.header);
      expect(res.status).toBe(403);
    }
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "PENDENTE", pagamentos: [] });
  });

  it("retorna 409 ao pagar duas vezes", async () => {
    const reserva = await criarReserva();
    await pagar(reserva.id);

    const res = await pagar(reserva.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_JA_PAGA");
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "CONFIRMADA", pagamentos: ["PAGO"] });
  });

  it("dois pagamentos simultâneos: um passa, o outro recebe 409 e só existe 1 PAGO", async () => {
    const reserva = await criarReserva();

    const respostas = await Promise.all([pagar(reserva.id), pagar(reserva.id), pagar(reserva.id)]);

    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "CONFIRMADA", pagamentos: ["PAGO"] });
  });

  it("retorna 409 ao pagar reserva já marcada como EXPIRADA", async () => {
    const reserva = await criarReserva({ status: "EXPIRADA", expiraEm: PASSADO });

    const res = await pagar(reserva.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_EXPIRADA");
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "EXPIRADA", pagamentos: [] });
  });

  it("recusa reserva vencida que o job ainda não marcou, e já a marca como EXPIRADA", async () => {
    const reserva = await criarReserva({ expiraEm: PASSADO }); // status ainda PENDENTE
    const cobrar = jest.spyOn(gateway, "cobrar");

    const res = await pagar(reserva.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_EXPIRADA");
    expect(cobrar).not.toHaveBeenCalled(); // nem chegou a cobrar
    // A correção do status foi gravada (não foi desfeita junto com o erro).
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "EXPIRADA", pagamentos: [] });
  });

  it("retorna 409 ao pagar reserva CANCELADA", async () => {
    const reserva = await criarReserva({ status: "CANCELADA" });

    const res = await pagar(reserva.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_NAO_PAGAVEL");
  });

  it("gateway recusou: 402, tentativa registrada como CANCELADO e a reserva continua PENDENTE", async () => {
    const reserva = await criarReserva();
    jest
      .spyOn(gateway, "cobrar")
      .mockResolvedValueOnce({ aprovado: false, transacaoId: "sim_recusada", motivo: "cartão recusado" });

    const recusado = await pagar(reserva.id);

    expect(recusado.status).toBe(402);
    expect(recusado.body.erro.codigo).toBe("PAGAMENTO_RECUSADO");
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "PENDENTE", pagamentos: ["CANCELADO"] });

    // Dentro do prazo, pode tentar de novo (o índice parcial só limita os PAGO).
    const segundaTentativa = await pagar(reserva.id);
    expect(segundaTentativa.status).toBe(201);
  });

  it("gateway com erro inesperado: 500 e nada é gravado", async () => {
    const reserva = await criarReserva();
    jest.spyOn(console, "error").mockImplementation(() => {}); // o errorHandler loga o 500
    jest.spyOn(gateway, "cobrar").mockRejectedValueOnce(new Error("gateway fora do ar"));

    const res = await pagar(reserva.id);

    expect(res.status).toBe(500);
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "PENDENTE", pagamentos: [] });
  });

  it.each([
    ["valor no body", { valor: 1 }],
    ["status no body", { status: "PAGO" }],
    ["reservaId em texto", { reservaId: "1" }],
  ])("retorna 400 com %s", async (_caso, corpo) => {
    const reserva = await criarReserva();

    const res = await request(app).post("/pagamentos").set(aluno.header).send({ reservaId: reserva.id, ...corpo });

    expect(res.status).toBe(400);
  });

  it("retorna 404 para reserva inexistente e 401 sem token", async () => {
    expect((await pagar(999999)).status).toBe(404);
    expect((await request(app).post("/pagamentos").send({ reservaId: 1 })).status).toBe(401);
  });

  it("o banco recusa um segundo pagamento PAGO para a mesma reserva (índice parcial)", async () => {
    const reserva = await criarReserva();
    const pago = { reservaId: reserva.id, valor: "100.00", status: "PAGO" as const };
    await prisma.pagamento.create({ data: pago });

    await expect(prisma.pagamento.create({ data: pago })).rejects.toThrow("pagamentos_um_pago_por_reserva");
  });
});

describe("cancelar reserva paga (reembolso por faixa de antecedência)", () => {
  // Início relativo a agora. Os limites exatos (24h, 2h) estão em reembolso.test.ts;
  // aqui as folgas são grandes para o tempo do próprio teste não mudar a faixa.
  const daquiA = (horas: number) => new Date(Date.now() + horas * 60 * 60 * 1000);

  async function reservaPaga(inicio: Date) {
    const reserva = await criarReserva({ inicio });
    await pagar(reserva.id);
    return reserva;
  }

  function cancelar(reservaId: number) {
    return request(app).patch(`/reservas/${reservaId}/cancelar`).set(aluno.header);
  }

  it("24h ou mais antes: reembolso de 100% e pagamento ESTORNADO", async () => {
    const reserva = await reservaPaga(daquiA(48));
    const estornar = jest.spyOn(gateway, "estornar");

    const res = await cancelar(reserva.id);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CANCELADA");
    expect(res.body.reembolso).toEqual({ percentual: 100, valor: "100.00" });
    expect(estornar).toHaveBeenCalledWith({ transacaoId: expect.stringMatching(/^sim_/), valor: "100.00" });
    const pagamento = await prisma.pagamento.findFirstOrThrow({ where: { reservaId: reserva.id } });
    expect(pagamento.status).toBe("ESTORNADO");
    expect(pagamento.valorReembolsado?.toFixed(2)).toBe("100.00");
    expect(pagamento.estornadoEm).toEqual(expect.any(Date));
  });

  it("entre 2h e 24h antes: reembolso de 50% e pagamento ESTORNADO_PARCIAL", async () => {
    const reserva = await reservaPaga(daquiA(5));
    const estornar = jest.spyOn(gateway, "estornar");

    const res = await cancelar(reserva.id);

    expect(res.status).toBe(200);
    expect(res.body.reembolso).toEqual({ percentual: 50, valor: "50.00" });
    expect(estornar).toHaveBeenCalledWith({ transacaoId: expect.stringMatching(/^sim_/), valor: "50.00" });
    const pagamento = await prisma.pagamento.findFirstOrThrow({ where: { reservaId: reserva.id } });
    expect(pagamento.status).toBe("ESTORNADO_PARCIAL");
    expect(pagamento.valorReembolsado?.toFixed(2)).toBe("50.00");
    expect(pagamento.estornadoEm).toEqual(expect.any(Date));
  });

  it("menos de 2h antes: cancela sem reembolso, pagamento continua PAGO e o gateway não é chamado", async () => {
    const reserva = await reservaPaga(daquiA(0.5));
    const estornar = jest.spyOn(gateway, "estornar");

    const res = await cancelar(reserva.id);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CANCELADA");
    expect(res.body.reembolso).toEqual({ percentual: 0, valor: "0.00" });
    expect(estornar).not.toHaveBeenCalled();
    const pagamento = await prisma.pagamento.findFirstOrThrow({ where: { reservaId: reserva.id } });
    expect(pagamento.status).toBe("PAGO");
    expect(pagamento.valorReembolsado?.toFixed(2)).toBe("0.00");
    expect(pagamento.estornadoEm).toBeNull();
  });

  it("cancelada sem reembolso libera o horário e não pode ser paga de novo", async () => {
    const reserva = await reservaPaga(daquiA(0.5));
    await cancelar(reserva.id);

    const outra = await criarReserva({ inicio: reserva.inicio });
    expect(outra.status).toBe("PENDENTE");
    const res = await pagar(reserva.id);
    expect(res.status).toBe(409);
  });

  it("se o estorno parcial falhar, nada muda: reserva CONFIRMADA e pagamento PAGO", async () => {
    const reserva = await reservaPaga(daquiA(5));
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(gateway, "estornar").mockRejectedValueOnce(new Error("gateway fora do ar"));

    const res = await cancelar(reserva.id);

    expect(res.status).toBe(500);
    expect(await estadoNoBanco(reserva.id)).toEqual({ status: "CONFIRMADA", pagamentos: ["PAGO"] });
    const pagamento = await prisma.pagamento.findFirstOrThrow({ where: { reservaId: reserva.id } });
    expect(pagamento.valorReembolsado).toBeNull();
  });

  it("cancelar uma PENDENTE não chama o estorno e responde reembolso: null", async () => {
    const reserva = await criarReserva();
    const estornar = jest.spyOn(gateway, "estornar");

    const res = await cancelar(reserva.id);

    expect(res.status).toBe(200);
    expect(res.body.reembolso).toBeNull();
    expect(estornar).not.toHaveBeenCalled();
  });

  it("o banco recusa reembolso maior que o valor pago (CHECK)", async () => {
    const reserva = await reservaPaga(daquiA(48));
    const pagamento = await prisma.pagamento.findFirstOrThrow({ where: { reservaId: reserva.id } });

    await expect(
      prisma.pagamento.update({ where: { id: pagamento.id }, data: { valorReembolsado: "100.01" } }),
    ).rejects.toThrow("pagamentos_reembolso_valido");
    await expect(
      prisma.pagamento.update({ where: { id: pagamento.id }, data: { valorReembolsado: "-1.00" } }),
    ).rejects.toThrow("pagamentos_reembolso_valido");
  });
});

describe("expiração", () => {
  it("expirarReservasVencidas só mexe em PENDENTE com prazo vencido", async () => {
    const vencida = await criarReserva({ expiraEm: PASSADO });
    // Outras reservas em outros horários (para não esbarrar na exclusion constraint).
    const outra = (inicio: string, dados: { status: "PENDENTE" | "CONFIRMADA"; expiraEm: Date }) =>
      prisma.reserva.create({
        data: {
          quadraId: quadra.id,
          clienteId: aluno.usuario.id,
          inicio: new Date(inicio),
          fim: new Date(new Date(inicio).getTime() + 3_600_000),
          valor: "100.00",
          ...dados,
        },
      });
    const noPrazo = await outra("2030-03-11T19:00:00-03:00", { status: "PENDENTE", expiraEm: new Date(INICIO) });
    const confirmada = await outra("2030-03-12T19:00:00-03:00", { status: "CONFIRMADA", expiraEm: PASSADO });

    const quantidade = await expirarReservasVencidas();

    expect(quantidade).toBe(1);
    const status = async (id: number) => (await prisma.reserva.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(vencida.id)).toBe("EXPIRADA");
    expect(await status(noPrazo.id)).toBe("PENDENTE");
    expect(await status(confirmada.id)).toBe("CONFIRMADA");
    expect(await expirarReservasVencidas()).toBe(0); // idempotente
  });

  it("o job periódico expira as reservas vencidas", async () => {
    const vencida = await criarReserva({ expiraEm: PASSADO });
    jest.spyOn(console, "log").mockImplementation(() => {});

    const parar = iniciarJobDeExpiracao(20);
    try {
      // Espera (até 2 s) o job rodar.
      for (let i = 0; i < 100; i++) {
        const { status } = await prisma.reserva.findUniqueOrThrow({ where: { id: vencida.id } });
        if (status === "EXPIRADA") break;
        await new Promise((r) => setTimeout(r, 20));
      }
    } finally {
      parar();
    }

    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: vencida.id } })).status).toBe("EXPIRADA");
  });

  it("prazo de pagamento: 30 min após a criação", async () => {
    const antes = Date.now();
    const res = await request(app).post("/reservas").set(aluno.header).send({ quadraId: quadra.id, inicio: INICIO });

    const expiraEm = new Date(res.body.expiraEm).getTime();
    expect(expiraEm).toBeGreaterThanOrEqual(antes + 30 * 60_000);
    expect(expiraEm).toBeLessThanOrEqual(Date.now() + 30 * 60_000);
  });

  it("prazo de pagamento nunca passa do início do jogo", async () => {
    // Próxima hora cheia (UTC = hora cheia em Brasília, -03:00): começa em até 60 min.
    const proximaHora = new Date(Math.ceil((Date.now() + 1000) / 3_600_000) * 3_600_000);

    const res = await request(app)
      .post("/reservas")
      .set(aluno.header)
      .send({ quadraId: quadra.id, inicio: proximaHora.toISOString() });

    expect(res.status).toBe(201);
    expect(new Date(res.body.expiraEm).getTime()).toBeLessThanOrEqual(proximaHora.getTime());
  });

  it("reserva vencida (ainda PENDENTE no banco) não bloqueia nova reserva no horário", async () => {
    const vencida = await criarReserva({ expiraEm: PASSADO });
    const outroAluno = await usuarioDoPapel("ALUNO");

    const res = await request(app).post("/reservas").set(outroAluno.header).send({ quadraId: quadra.id, inicio: INICIO });

    expect(res.status).toBe(201);
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: vencida.id } })).status).toBe("EXPIRADA");
  });

  it("a agenda do dia não mostra reserva vencida, mesmo antes do job (GET não grava)", async () => {
    const vencida = await criarReserva({ expiraEm: PASSADO });

    const res = await request(app).get(`/reservas?quadraId=${quadra.id}&dia=2030-03-10`).set(aluno.header);

    expect(res.body).toEqual([]);
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: vencida.id } })).status).toBe("PENDENTE");
  });

  it("cancelar reserva vencida responde 409 RESERVA_EXPIRADA e corrige o status", async () => {
    const vencida = await criarReserva({ expiraEm: PASSADO });

    const res = await request(app).patch(`/reservas/${vencida.id}/cancelar`).set(aluno.header);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("RESERVA_EXPIRADA");
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: vencida.id } })).status).toBe("EXPIRADA");
  });
});

describe("concorrência entre pagar, expirar e cancelar", () => {
  it("o job espera a trava do pagamento e não expira a reserva que acabou de ser paga", async () => {
    // Cenário determinístico: abrimos a transação "na mão" e seguramos a trava.
    // Prazo em 1 min; o job abaixo roda "1 hora no futuro", então a acharia vencida.
    const reserva = await criarReserva({ expiraEm: new Date(Date.now() + 60_000) });
    let jobTerminou = false;
    let job!: Promise<number>;

    await prisma.$transaction(async (tx) => {
      await travarReserva(tx, reserva.id);

      // O job roda "1 hora no futuro", quando a reserva já estaria vencida.
      job = expirarReservasVencidas(new Date(Date.now() + 3_600_000)).then((n) => {
        jobTerminou = true;
        return n;
      });
      await new Promise((r) => setTimeout(r, 200));
      expect(jobTerminou).toBe(false); // bloqueado esperando a trava

      await tx.reserva.update({ where: { id: reserva.id }, data: { status: "CONFIRMADA" } });
    }); // commit: libera a trava

    // O Postgres reavaliou o WHERE: a linha não é mais PENDENTE, então o job não a alterou.
    expect(await job).toBe(0);
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: reserva.id } })).status).toBe("CONFIRMADA");
  });

  it("pagar e expirar ao mesmo tempo nunca deixa estado inconsistente (10 rodadas)", async () => {
    for (let rodada = 0; rodada < 10; rodada++) {
      await prisma.pagamento.deleteMany();
      await prisma.reserva.deleteMany();
      const reserva = await criarReserva({ expiraEm: new Date(Date.now() + 60_000) });

      const [res] = await Promise.all([
        pagar(reserva.id),
        expirarReservasVencidas(new Date(Date.now() + 3_600_000)), // job "depois do prazo"
      ]);

      // Só dois finais são válidos: pago e confirmado, ou expirado sem pagamento.
      const estado = await estadoNoBanco(reserva.id);
      if (res.status === 201) {
        expect(estado).toEqual({ status: "CONFIRMADA", pagamentos: ["PAGO"] });
      } else {
        expect(res.body.erro.codigo).toBe("RESERVA_EXPIRADA");
        expect(estado).toEqual({ status: "EXPIRADA", pagamentos: [] });
      }
    }
  });

  it("pagar e cancelar ao mesmo tempo nunca deixa reserva cancelada com pagamento PAGO (10 rodadas)", async () => {
    for (let rodada = 0; rodada < 10; rodada++) {
      await prisma.pagamento.deleteMany();
      await prisma.reserva.deleteMany();
      const reserva = await criarReserva();

      const [pagamento, cancelamento] = await Promise.all([
        pagar(reserva.id),
        request(app).patch(`/reservas/${reserva.id}/cancelar`).set(aluno.header),
      ]);

      expect(cancelamento.status).toBe(200); // cancela em qualquer ordem
      const estado = await estadoNoBanco(reserva.id);
      if (pagamento.status === 201) {
        // Pagou antes: o cancelamento estornou.
        expect(estado).toEqual({ status: "CANCELADA", pagamentos: ["ESTORNADO"] });
      } else {
        // Cancelou antes: o pagamento foi recusado sem cobrar.
        expect(pagamento.body.erro.codigo).toBe("RESERVA_NAO_PAGAVEL");
        expect(estado).toEqual({ status: "CANCELADA", pagamentos: [] });
      }
    }
  });
});
