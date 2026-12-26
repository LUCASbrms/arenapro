import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { PRAZO_NO_SHOW_EM_MS, situacaoNoShow } from "../src/modules/reservas/finalizacao";
import { realizarReservasEncerradas, statusEfetivo, travarReserva } from "../src/modules/reservas/reservas.service";
import { iniciarJobDeRealizacao } from "../src/jobs/realizarReservas";
import { usuarioDoPapel } from "./helpers/auth";

// Testes de no-show e finalização (REALIZADA) das reservas.
// Sem relógio falso: os limites exatos são testados na função pura e no service,
// que recebem o "agora"; nos testes pela API, o fim do jogo é relativo a agora, com folga.

const UMA_HORA = 60 * 60 * 1000;
type Status = "PENDENTE" | "CONFIRMADA" | "CANCELADA" | "EXPIRADA" | "NO_SHOW" | "REALIZADA";

let quadra: { id: number };
let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
let admin: Awaited<ReturnType<typeof usuarioDoPapel>>;
beforeEach(async () => {
  quadra = await prisma.quadra.create({ data: { nome: "Quadra Teste", modalidades: ["VOLEI"] } });
  aluno = await usuarioDoPapel("ALUNO");
  admin = await usuarioDoPapel("ADMIN");
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Reserva de 1h direto no banco (cenário), por padrão CONFIRMADA e com Pagamento PAGO.
// Reservas do mesmo teste precisam de fins diferentes (exclusion constraint na mesma quadra).
async function criarReserva(fim: Date, dados: { status?: Status; clienteId?: number } = {}) {
  const status = dados.status ?? "CONFIRMADA";
  const inicio = new Date(fim.getTime() - UMA_HORA);
  return prisma.reserva.create({
    data: {
      quadraId: quadra.id,
      clienteId: dados.clienteId ?? aluno.usuario.id,
      inicio,
      fim,
      valor: "100.00",
      expiraEm: inicio,
      status,
      ...(status === "CONFIRMADA" || status === "NO_SHOW" || status === "REALIZADA"
        ? { pagamentos: { create: { valor: "100.00", status: "PAGO", pagoEm: inicio } } }
        : {}),
    },
  });
}

const horasAtras = (horas: number) => new Date(Date.now() - horas * UMA_HORA);

async function statusNoBanco(id: number) {
  return (await prisma.reserva.findUniqueOrThrow({ where: { id } })).status;
}

describe("situacaoNoShow (janela [fim, fim + 24h))", () => {
  const FIM = new Date("2030-03-10T20:00:00-03:00");
  const depoisDoFim = (ms: number) => new Date(FIM.getTime() + ms);

  it.each([
    ["1ms antes do fim", -1, "JOGO_NAO_TERMINOU"],
    ["exatamente no fim", 0, "JANELA_ABERTA"],
    ["1h depois do fim", UMA_HORA, "JANELA_ABERTA"],
    ["24h - 1ms depois do fim", PRAZO_NO_SHOW_EM_MS - 1, "JANELA_ABERTA"],
    ["exatamente 24h depois do fim", PRAZO_NO_SHOW_EM_MS, "PRAZO_ENCERRADO"],
    ["48h depois do fim", 2 * PRAZO_NO_SHOW_EM_MS, "PRAZO_ENCERRADO"],
  ])("%s -> %s", (_descricao, ms, situacao) => {
    expect(situacaoNoShow(FIM, depoisDoFim(ms))).toBe(situacao);
  });
});

describe("statusEfetivo (vale na leitura, mesmo com os jobs parados)", () => {
  const FIM = new Date("2030-03-10T20:00:00-03:00");
  const EXPIRA = new Date("2030-03-10T18:30:00-03:00");
  const em = (status: Status, agora: Date) => statusEfetivo({ status, fim: FIM, expiraEm: EXPIRA }, agora);

  it("PENDENTE vira EXPIRADA exatamente no prazo de pagamento", () => {
    expect(em("PENDENTE", new Date(EXPIRA.getTime() - 1))).toBe("PENDENTE");
    expect(em("PENDENTE", EXPIRA)).toBe("EXPIRADA");
  });

  it("CONFIRMADA vira REALIZADA exatamente 24h depois do fim", () => {
    expect(em("CONFIRMADA", new Date(FIM.getTime() + PRAZO_NO_SHOW_EM_MS - 1))).toBe("CONFIRMADA");
    expect(em("CONFIRMADA", new Date(FIM.getTime() + PRAZO_NO_SHOW_EM_MS))).toBe("REALIZADA");
  });

  it.each(["CANCELADA", "EXPIRADA", "NO_SHOW", "REALIZADA"] as const)("%s é final: não muda", (status) => {
    expect(em(status, new Date(FIM.getTime() + 10 * PRAZO_NO_SHOW_EM_MS))).toBe(status);
  });
});

it("GET /reservas/minhas devolve o status efetivo sem gravar no banco (job parado)", async () => {
  const antiga = await criarReserva(horasAtras(30));
  const recente = await criarReserva(horasAtras(10));
  const naoPaga = await criarReserva(horasAtras(5), { status: "PENDENTE" });

  const res = await request(app).get("/reservas/minhas").set(aluno.header);

  expect(res.body.map((r: { status: string }) => r.status)).toEqual(["REALIZADA", "CONFIRMADA", "EXPIRADA"]);
  expect(await Promise.all([antiga, recente, naoPaga].map((r) => statusNoBanco(r.id)))).toEqual([
    "CONFIRMADA",
    "CONFIRMADA",
    "PENDENTE",
  ]);
});

describe("realizarReservasEncerradas (CONFIRMADA -> REALIZADA)", () => {
  const FIM = new Date("2030-03-10T20:00:00-03:00");

  it("exatamente 24h depois do fim vira REALIZADA; 1ms antes, não", async () => {
    const reserva = await criarReserva(FIM);

    expect(await realizarReservasEncerradas(new Date(FIM.getTime() + PRAZO_NO_SHOW_EM_MS - 1))).toBe(0);
    expect(await statusNoBanco(reserva.id)).toBe("CONFIRMADA");

    expect(await realizarReservasEncerradas(new Date(FIM.getTime() + PRAZO_NO_SHOW_EM_MS))).toBe(1);
    expect(await statusNoBanco(reserva.id)).toBe("REALIZADA");
  });

  it("só mexe em CONFIRMADA e é idempotente", async () => {
    const outros: Status[] = ["PENDENTE", "CANCELADA", "EXPIRADA", "NO_SHOW"];
    const confirmada = await criarReserva(FIM);
    const demais = await Promise.all(
      outros.map((status, i) => criarReserva(new Date(FIM.getTime() - (i + 1) * UMA_HORA), { status })),
    );
    const muitoDepois = new Date(FIM.getTime() + 10 * PRAZO_NO_SHOW_EM_MS);

    expect(await realizarReservasEncerradas(muitoDepois)).toBe(1);
    expect(await realizarReservasEncerradas(muitoDepois)).toBe(0); // rodar de novo não muda nada

    expect(await statusNoBanco(confirmada.id)).toBe("REALIZADA");
    expect(await Promise.all(demais.map((r) => statusNoBanco(r.id)))).toEqual(outros);
  });

  it("o job periódico marca as reservas antigas como REALIZADA", async () => {
    const antiga = await criarReserva(horasAtras(25));
    jest.spyOn(console, "log").mockImplementation(() => {});

    const parar = iniciarJobDeRealizacao(20);
    try {
      // Espera (até 2 s) o job rodar.
      for (let i = 0; i < 100; i++) {
        if ((await statusNoBanco(antiga.id)) === "REALIZADA") break;
        await new Promise((r) => setTimeout(r, 20));
      }
    } finally {
      parar();
    }

    expect(await statusNoBanco(antiga.id)).toBe("REALIZADA");
  });
});

describe("PATCH /reservas/:id/no-show", () => {
  function marcarNoShow(id: number, header = admin.header) {
    return request(app).patch(`/reservas/${id}/no-show`).set(header);
  }

  it("ADMIN marca no-show dentro da janela; o pagamento continua PAGO, sem reembolso", async () => {
    const reserva = await criarReserva(horasAtras(1));

    const res = await marcarNoShow(reserva.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: reserva.id, status: "NO_SHOW", valor: "100.00" });
    const pagamento = await prisma.pagamento.findFirstOrThrow({ where: { reservaId: reserva.id } });
    expect(pagamento.status).toBe("PAGO");
    expect(pagamento.valorReembolsado).toBeNull();
    expect(pagamento.estornadoEm).toBeNull();
  });

  it("logo depois do fim do jogo já pode marcar", async () => {
    const reserva = await criarReserva(new Date(Date.now() - 1000));

    expect((await marcarNoShow(reserva.id)).status).toBe(200);
  });

  it.each(["ALUNO", "PROFESSOR"] as const)("%s não pode marcar no-show (403)", async (papel) => {
    const reserva = await criarReserva(horasAtras(1));
    const outro = await usuarioDoPapel(papel);

    const res = await marcarNoShow(reserva.id, outro.header);

    expect(res.status).toBe(403);
    expect(await statusNoBanco(reserva.id)).toBe("CONFIRMADA");
  });

  it("nem o próprio cliente da reserva pode marcar (403)", async () => {
    const reserva = await criarReserva(horasAtras(1));

    expect((await marcarNoShow(reserva.id, aluno.header)).status).toBe(403);
  });

  it("retorna 401 sem token e 404 para reserva inexistente", async () => {
    expect((await request(app).patch("/reservas/1/no-show")).status).toBe(401);
    const res = await marcarNoShow(999999);
    expect(res.status).toBe(404);
    expect(res.body.erro.codigo).toBe("RESERVA_NAO_ENCONTRADA");
  });

  it("retorna 409 JOGO_NAO_TERMINOU durante o jogo e antes dele", async () => {
    const emAndamento = await criarReserva(new Date(Date.now() + 30 * 60 * 1000));
    const futura = await criarReserva(new Date(Date.now() + 48 * UMA_HORA));

    for (const reserva of [emAndamento, futura]) {
      const res = await marcarNoShow(reserva.id);
      expect(res.status).toBe(409);
      expect(res.body.erro.codigo).toBe("JOGO_NAO_TERMINOU");
      expect(await statusNoBanco(reserva.id)).toBe("CONFIRMADA");
    }
  });

  it("depois de 24h do fim: 409 PRAZO_NO_SHOW_ENCERRADO e já corrige para REALIZADA (sem esperar o job)", async () => {
    const reserva = await criarReserva(horasAtras(25));

    const res = await marcarNoShow(reserva.id);

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("PRAZO_NO_SHOW_ENCERRADO");
    expect(await statusNoBanco(reserva.id)).toBe("REALIZADA");
  });

  it.each(["PENDENTE", "CANCELADA", "EXPIRADA", "NO_SHOW", "REALIZADA"] as const)(
    "retorna 409 para reserva %s",
    async (status) => {
      const reserva = await criarReserva(horasAtras(1), { status });

      const res = await marcarNoShow(reserva.id);

      expect(res.status).toBe(409);
      expect(res.body.erro.codigo).toBe("RESERVA_NAO_MARCAVEL_NO_SHOW");
      expect(await statusNoBanco(reserva.id)).toBe(status);
    },
  );

  it("dois no-shows simultâneos: um passa e o outro recebe 409", async () => {
    const reserva = await criarReserva(horasAtras(1));

    const respostas = await Promise.all([marcarNoShow(reserva.id), marcarNoShow(reserva.id)]);

    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await statusNoBanco(reserva.id)).toBe("NO_SHOW");
  });

  it("o job espera a trava do no-show e não sobrescreve o NO_SHOW com REALIZADA", async () => {
    // Cenário determinístico: seguramos a trava "na mão", como faz o marcarNoShow.
    const reserva = await criarReserva(horasAtras(1));
    let jobTerminou = false;
    let job!: Promise<number>;

    await prisma.$transaction(async (tx) => {
      await travarReserva(tx, reserva.id);

      // O job roda "2 dias no futuro", quando a reserva já seria REALIZADA.
      job = realizarReservasEncerradas(new Date(Date.now() + 2 * PRAZO_NO_SHOW_EM_MS)).then((n) => {
        jobTerminou = true;
        return n;
      });
      await new Promise((r) => setTimeout(r, 200));
      expect(jobTerminou).toBe(false); // bloqueado esperando a trava

      await tx.reserva.update({ where: { id: reserva.id }, data: { status: "NO_SHOW" } });
    }); // commit: libera a trava

    // O Postgres reavaliou o WHERE: a linha não é mais CONFIRMADA.
    expect(await job).toBe(0);
    expect(await statusNoBanco(reserva.id)).toBe("NO_SHOW");
  });

  it("reserva NO_SHOW continua ocupando o horário", async () => {
    const reserva = await criarReserva(horasAtras(1), { status: "NO_SHOW" });

    await expect(
      prisma.reserva.create({
        data: {
          quadraId: quadra.id,
          clienteId: aluno.usuario.id,
          inicio: reserva.inicio,
          fim: reserva.fim,
          valor: "100.00",
          expiraEm: reserva.inicio,
        },
      }),
    ).rejects.toThrow("reservas_sem_sobreposicao");
  });
});

describe("GET /relatorios/no-shows", () => {
  function relatorio(header = admin.header) {
    return request(app).get("/relatorios/no-shows").set(header);
  }

  it("lista vazia quando ninguém tem no-show", async () => {
    await criarReserva(horasAtras(1)); // CONFIRMADA não conta

    const res = await relatorio();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("conta só NO_SHOW, ordena pela quantidade e não lista quem não tem no-show", async () => {
    const outro = await usuarioDoPapel("ALUNO");
    const semNoShow = await usuarioDoPapel("ALUNO");
    // aluno: 2 no-shows (+ 1 REALIZADA e 1 CANCELADA que não contam); outro: 1 no-show.
    const maisRecente = await criarReserva(horasAtras(2), { status: "NO_SHOW" });
    await criarReserva(horasAtras(30), { status: "NO_SHOW" });
    await criarReserva(horasAtras(50), { status: "REALIZADA" });
    await criarReserva(horasAtras(70), { status: "CANCELADA" });
    await criarReserva(horasAtras(4), { status: "NO_SHOW", clienteId: outro.usuario.id });
    await criarReserva(horasAtras(6), { status: "REALIZADA", clienteId: semNoShow.usuario.id });

    const res = await relatorio();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        cliente: { id: aluno.usuario.id, nome: aluno.usuario.nome, email: aluno.usuario.email },
        quantidade: 2,
        ultimoNoShow: maisRecente.inicio.toISOString(),
      },
      {
        cliente: { id: outro.usuario.id, nome: outro.usuario.nome, email: outro.usuario.email },
        quantidade: 1,
        ultimoNoShow: expect.any(String),
      },
    ]);
  });

  it("empate na quantidade: ordem alfabética pelo nome", async () => {
    const zeca = await prisma.usuario.create({
      data: { nome: "Zeca Fictício", email: "zeca@teste.dev", senhaHash: "hash-ficticio" },
    });
    const ana = await prisma.usuario.create({
      data: { nome: "Ana Fictícia", email: "ana@teste.dev", senhaHash: "hash-ficticio" },
    });
    await criarReserva(horasAtras(2), { status: "NO_SHOW", clienteId: zeca.id });
    await criarReserva(horasAtras(4), { status: "NO_SHOW", clienteId: ana.id });

    const res = await relatorio();

    expect(res.body.map((item: { cliente: { nome: string } }) => item.cliente.nome)).toEqual([
      "Ana Fictícia",
      "Zeca Fictício",
    ]);
  });

  it("não expõe a senha (nem o hash)", async () => {
    await criarReserva(horasAtras(2), { status: "NO_SHOW" });

    const res = await relatorio();

    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0].cliente).sort()).toEqual(["email", "id", "nome"]);
    expect(JSON.stringify(res.body)).not.toContain("hash");
  });

  it.each(["ALUNO", "PROFESSOR"] as const)("%s recebe 403", async (papel) => {
    const outro = await usuarioDoPapel(papel);
    expect((await relatorio(outro.header)).status).toBe(403);
  });

  it("retorna 401 sem token", async () => {
    expect((await request(app).get("/relatorios/no-shows")).status).toBe(401);
  });
});
