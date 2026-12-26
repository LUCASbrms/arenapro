import request from "supertest";
import app from "../src/app";
import type { StatusReserva } from "../src/generated/prisma/client";
import { diaEmSaoPaulo } from "../src/lib/fuso";
import { prisma } from "../src/lib/prisma";
import { agendaDoDia } from "../src/modules/reservas/reservas.service";
import { headerDoPapel, usuarioDoPapel } from "./helpers/auth";
import { quadraNoBanco } from "./helpers/turmas";

// GET /reservas/agenda?dia=: agenda do dia de todas as quadras, com o nome do cliente, só ADMIN.
// Os limites da janela de no-show são conferidos no service, que recebe o "agora".

const ROTA = "/reservas/agenda";
const DIA = "2030-03-10";
const AS_19H = new Date("2030-03-10T19:00:00-03:00");
const UMA_HORA = 60 * 60 * 1000;
const FIM = new Date(AS_19H.getTime() + UMA_HORA);

let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
let admin: Record<string, string>;
let quadra: { id: number; nome: string };

beforeEach(async () => {
  aluno = await usuarioDoPapel("ALUNO");
  admin = await headerDoPapel("ADMIN");
  quadra = await quadraNoBanco();
});

function reservar(status: StatusReserva, inicio = AS_19H, quadraId = quadra.id, expiraEm = inicio) {
  return prisma.reserva.create({
    data: {
      quadraId,
      clienteId: aluno.usuario.id,
      inicio,
      fim: new Date(inicio.getTime() + UMA_HORA),
      status,
      valor: "100.00",
      expiraEm,
    },
  });
}

describe("GET /reservas/agenda", () => {
  it("401 sem token e 403 para ALUNO e PROFESSOR", async () => {
    expect((await request(app).get(`${ROTA}?dia=${DIA}`)).status).toBe(401);
    expect((await request(app).get(`${ROTA}?dia=${DIA}`).set(aluno.header)).status).toBe(403);
    expect((await request(app).get(`${ROTA}?dia=${DIA}`).set(await headerDoPapel("PROFESSOR"))).status).toBe(403);
  });

  it("400 sem o dia ou com o dia em outro formato", async () => {
    expect((await request(app).get(ROTA).set(admin)).status).toBe(400);
    expect((await request(app).get(`${ROTA}?dia=10/03/2030`).set(admin)).status).toBe(400);
  });

  it("traz todas as quadras do dia, com o nome do cliente e sem e-mail nem senha", async () => {
    const outra = await quadraNoBanco();
    const r1 = await reservar("CONFIRMADA");
    const r2 = await reservar("PENDENTE", new Date(AS_19H.getTime() + UMA_HORA), outra.id);
    await reservar("CONFIRMADA", new Date(AS_19H.getTime() + 24 * UMA_HORA)); // dia seguinte

    const res = await request(app).get(`${ROTA}?dia=${DIA}`).set(admin);

    expect(res.status).toBe(200);
    const cliente = { id: aluno.usuario.id, nome: aluno.usuario.nome };
    // toEqual é exato: qualquer campo a mais do cliente faria o teste falhar.
    expect(res.body).toEqual([
      {
        id: r1.id,
        inicio: "2030-03-10T22:00:00.000Z",
        fim: "2030-03-10T23:00:00.000Z",
        status: "CONFIRMADA",
        quadra: { id: quadra.id, nome: quadra.nome },
        cliente,
        podeMarcarNoShow: false, // ainda não terminou
      },
      expect.objectContaining({ id: r2.id, status: "PENDENTE", quadra: { id: outra.id, nome: outra.nome }, cliente }),
    ]);
  });

  it("não mostra canceladas, expiradas nem PENDENTE vencida", async () => {
    await reservar("CANCELADA");
    await reservar("EXPIRADA");
    await reservar("PENDENTE", AS_19H, quadra.id, new Date(Date.now() - UMA_HORA));

    const res = await request(app).get(`${ROTA}?dia=${DIA}`).set(admin);

    expect(res.body).toEqual([]);
  });

  it("a agenda dos alunos continua sem nenhum dado do cliente", async () => {
    const reserva = await reservar("CONFIRMADA");

    const res = await request(app).get(`/reservas?quadraId=${quadra.id}&dia=${DIA}`).set(aluno.header);

    expect(res.body).toEqual([
      {
        id: reserva.id,
        quadraId: quadra.id,
        inicio: "2030-03-10T22:00:00.000Z",
        fim: "2030-03-10T23:00:00.000Z",
        status: "CONFIRMADA",
      },
    ]);
  });

  it("depois de marcar no-show, a reserva aparece como NO_SHOW e sem o botão", async () => {
    // Jogo que terminou há pouco (a rota usa o relógio de verdade).
    const inicio = new Date(Math.floor(Date.now() / UMA_HORA) * UMA_HORA - 2 * UMA_HORA);
    const reserva = await reservar("CONFIRMADA", inicio);
    const url = `${ROTA}?dia=${diaEmSaoPaulo(inicio)}`;

    const antes = await request(app).get(url).set(admin);
    expect(antes.body[0]).toMatchObject({ status: "CONFIRMADA", podeMarcarNoShow: true });

    expect((await request(app).patch(`/reservas/${reserva.id}/no-show`).set(admin)).status).toBe(200);

    const depois = await request(app).get(url).set(admin);
    expect(depois.body[0]).toMatchObject({ status: "NO_SHOW", podeMarcarNoShow: false });
  });
});

describe("agendaDoDia: limites da janela de no-show", () => {
  const noInstante = async (ms: number) => (await agendaDoDia(DIA, new Date(FIM.getTime() + ms)))[0];

  it.each([
    ["1ms antes do fim", -1, false, "CONFIRMADA"],
    ["exatamente no fim", 0, true, "CONFIRMADA"],
    ["1ms antes de 24h do fim", 24 * UMA_HORA - 1, true, "CONFIRMADA"],
    ["exatamente 24h depois do fim", 24 * UMA_HORA, false, "REALIZADA"],
  ])("%s", async (_caso, ms, podeMarcarNoShow, status) => {
    const { id } = await reservar("CONFIRMADA");

    expect(await noInstante(ms)).toMatchObject({ podeMarcarNoShow, status });
    // O GET não grava: no banco continua CONFIRMADA.
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id } })).status).toBe("CONFIRMADA");
  });

  it.each(["PENDENTE", "REALIZADA", "NO_SHOW"] as const)("%s nunca pode ser marcada", async (status) => {
    await reservar(status, AS_19H, quadra.id, new Date(FIM.getTime() + 2 * UMA_HORA));

    expect(await noInstante(UMA_HORA)).toMatchObject({ podeMarcarNoShow: false, status });
  });
});
