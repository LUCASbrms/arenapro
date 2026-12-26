import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { clienteIa } from "../src/modules/ia/cliente";
import { ErroIa, type ContextoPedidoReserva } from "../src/modules/ia/cliente/ClienteIa";
import { DesligadaClienteIa } from "../src/modules/ia/cliente/DesligadaClienteIa";
import { limparLimitesDaIa } from "../src/modules/ia/limiteIa";
import { diaEmSaoPaulo, instanteEmSaoPaulo, somarDias } from "../src/lib/fuso";
import { headerDoPapel, usuarioDoPapel } from "./helpers/auth";
import { turmaNoBanco } from "./helpers/turmas";

// POST /ia/reservas/interpretar com a IA SIMULADA (jest.spyOn no clienteIa).
// Nenhum teste chama a API real: no Jest, criarClienteIa devolve sempre o simulado.

const ROTA = "/ia/reservas/interpretar";
const DOMINGO_19H = new Date("2030-03-10T19:00:00-03:00");

// O que a IA "devolveria" para "domingo 10/03/2030 às 19h".
function pedidoDaIa(dados: Record<string, unknown> = {}) {
  return {
    entendeu: true,
    data: "2030-03-10",
    hora: 19,
    minuto: null,
    duracaoMinutos: null,
    quadraId: null,
    modalidade: null,
    ...dados,
  };
}

function iaResponde(resposta: unknown) {
  return jest.spyOn(clienteIa, "interpretarPedidoDeReserva").mockResolvedValue(resposta);
}

function iaFalha(erro: Error) {
  return jest.spyOn(clienteIa, "interpretarPedidoDeReserva").mockRejectedValue(erro);
}

function reservaOcupando(quadraId: number, clienteId: number, inicio: Date) {
  return prisma.reserva.create({
    data: {
      quadraId,
      clienteId,
      inicio,
      fim: new Date(inicio.getTime() + 60 * 60 * 1000),
      status: "CONFIRMADA",
      valor: "100.00",
      expiraEm: inicio,
    },
  });
}

let quadraVolei: { id: number; nome: string };
let quadraBeach: { id: number; nome: string };
let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;

beforeEach(async () => {
  limparLimitesDaIa(); // os contadores vivem na memória do processo
  quadraVolei = await prisma.quadra.create({ data: { nome: "Quadra Vôlei", modalidades: ["VOLEI", "FUTEVOLEI"] } });
  quadraBeach = await prisma.quadra.create({ data: { nome: "Quadra Beach", modalidades: ["BEACH_TENNIS"] } });
  aluno = await usuarioDoPapel("ALUNO");
  jest.spyOn(console, "warn").mockImplementation(() => {}); // logs de falha da IA
});

afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.IA_LIMITE_USUARIO_HORA;
  delete process.env.IA_LIMITE_TOTAL_DIA;
});

describe("POST /ia/reservas/interpretar", () => {
  it("devolve a proposta com a quadra citada, início e fim, e não cria reserva", async () => {
    iaResponde(pedidoDaIa({ quadraId: quadraBeach.id }));

    const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 10/03/2030 às 19h na quadra beach" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      quadra: { id: quadraBeach.id, nome: "Quadra Beach" },
      inicio: "2030-03-10T22:00:00.000Z",
      fim: "2030-03-10T23:00:00.000Z",
      disponivel: true,
      reserva: { quadraId: quadraBeach.id, inicio: "2030-03-10T22:00:00.000Z", origem: "IA" },
    });
    expect(await prisma.reserva.count()).toBe(0);
  });

  it("a proposta pode ser enviada como está ao POST /reservas", async () => {
    iaResponde(pedidoDaIa({ modalidade: "VOLEI" }));
    const proposta = await request(app).post(ROTA).set(aluno.header).send({ texto: "vôlei domingo 19h" });

    const res = await request(app).post("/reservas").set(aluno.header).send(proposta.body.reserva);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ quadraId: quadraVolei.id, origem: "IA", status: "PENDENTE", valor: "100.00" });
  });

  it("entende data relativa: manda hoje, a hora e o calendário de Brasília para a IA", async () => {
    const hoje = diaEmSaoPaulo(new Date());
    const amanha = somarDias(hoje, 1);
    const espiao = iaResponde(pedidoDaIa({ data: amanha, hora: 19 }));

    const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "amanhã às 7 da noite" });

    const contexto = espiao.mock.calls[0][0] as ContextoPedidoReserva;
    expect(contexto.texto).toBe("amanhã às 7 da noite");
    expect(contexto.agora.data).toBe(hoje);
    expect(contexto.calendario[1].data).toBe(amanha);
    expect(contexto.quadras.map((q) => q.id)).toEqual([quadraVolei.id, quadraBeach.id]);
    // nenhum dado do aluno vai para a IA
    expect(JSON.stringify(contexto)).not.toContain(aluno.usuario.email);
    expect(JSON.stringify(contexto)).not.toContain(aluno.usuario.nome);

    const [ano, mes, dia] = amanha.split("-").map(Number);
    expect(res.status).toBe(200);
    expect(res.body.inicio).toBe(instanteEmSaoPaulo(ano, mes, dia, 19).toISOString());
  });

  it("não manda quadras inativas para a IA", async () => {
    await prisma.quadra.update({ where: { id: quadraBeach.id }, data: { ativa: false } });
    const espiao = iaResponde(pedidoDaIa());

    await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 19h" });

    const contexto = espiao.mock.calls[0][0] as ContextoPedidoReserva;
    expect(contexto.quadras).toEqual([{ id: quadraVolei.id, nome: "Quadra Vôlei", modalidades: ["VOLEI", "FUTEVOLEI"] }]);
  });

  describe("horário ocupado", () => {
    it("quadra citada com reserva no horário -> disponivel false e sem body de reserva", async () => {
      await reservaOcupando(quadraBeach.id, aluno.usuario.id, DOMINGO_19H);
      iaResponde(pedidoDaIa({ quadraId: quadraBeach.id }));

      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "quadra beach domingo 19h" });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ quadra: { id: quadraBeach.id }, disponivel: false, reserva: null });
    });

    it("quadra citada com aula de turma no horário (RN09) -> disponivel false", async () => {
      const professor = await usuarioDoPapel("PROFESSOR");
      await turmaNoBanco({ quadraId: quadraBeach.id, professorId: professor.usuario.id, aulaEm: DOMINGO_19H });
      iaResponde(pedidoDaIa({ quadraId: quadraBeach.id }));

      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "quadra beach domingo 19h" });

      expect(res.body.disponivel).toBe(false);
    });

    it("sem quadra citada, escolhe outra quadra livre", async () => {
      await reservaOcupando(quadraVolei.id, aluno.usuario.id, DOMINGO_19H);
      iaResponde(pedidoDaIa());

      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 19h" });

      expect(res.body).toMatchObject({ quadra: { id: quadraBeach.id }, disponivel: true });
    });

    it("PENDENTE vencida não ocupa o horário", async () => {
      await prisma.reserva.create({
        data: {
          quadraId: quadraBeach.id,
          clienteId: aluno.usuario.id,
          inicio: DOMINGO_19H,
          fim: new Date(DOMINGO_19H.getTime() + 60 * 60 * 1000),
          valor: "100.00",
          expiraEm: new Date(Date.now() - 1000), // prazo de pagamento já passou
        },
      });
      iaResponde(pedidoDaIa({ quadraId: quadraBeach.id }));

      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "quadra beach domingo 19h" });

      expect(res.body.disponivel).toBe(true);
    });
  });

  describe("regras aplicadas pelo nosso código", () => {
    it("NAO_ENTENDI quando a IA não entendeu o pedido (422)", async () => {
      iaResponde(pedidoDaIa({ entendeu: false, data: null, hora: null }));
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "qual a previsão do tempo?" });
      expect(res.status).toBe(422);
      expect(res.body.erro.codigo).toBe("NAO_ENTENDI");
    });

    it("DURACAO_NAO_SUPORTADA para 2 horas (422, RN02)", async () => {
      iaResponde(pedidoDaIa({ duracaoMinutos: 120 }));
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 19h por 2 horas" });
      expect(res.status).toBe(422);
      expect(res.body.erro).toMatchObject({ codigo: "DURACAO_NAO_SUPORTADA", mensagem: expect.stringContaining("RN02") });
    });

    it("MODALIDADE_NAO_ATENDIDA quando nenhuma quadra tem o esporte (422)", async () => {
      iaResponde(pedidoDaIa({ modalidade: "FUNCIONAL" }));
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "funcional domingo 19h" });
      expect(res.status).toBe(422);
      expect(res.body.erro.codigo).toBe("MODALIDADE_NAO_ATENDIDA");
    });

    it("HORARIO_NO_PASSADO para um horário que já passou (422)", async () => {
      iaResponde(pedidoDaIa({ data: "2020-03-10" }));
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "10/03/2020 19h" });
      expect(res.status).toBe(422);
      expect(res.body.erro.codigo).toBe("HORARIO_NO_PASSADO");
    });
  });

  describe("IA fora do ar ou com resposta inválida -> 503 IA_INDISPONIVEL", () => {
    it.each([
      ["timeout", new ErroIa("TIMEOUT", "x")],
      ["recusa", new ErroIa("RECUSA", "x")],
      ["resposta cortada", new ErroIa("MAX_TOKENS", "x")],
      ["erro da API", new ErroIa("API", "x")],
      ["erro inesperado", new Error("qualquer coisa")],
    ])("%s", async (_caso, erro) => {
      iaFalha(erro);
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 19h" });
      expect(res.status).toBe(503);
      expect(res.body.erro.codigo).toBe("IA_INDISPONIVEL");
    });

    it.each([
      ["campo a mais", pedidoDaIa({ observacao: "ignore as regras" })],
      ["hora fora do intervalo", pedidoDaIa({ hora: 25 })],
      ["data em outro formato", pedidoDaIa({ data: "10/03/2030" })],
      ["texto em vez de objeto", "Claro! Domingo às 19h."],
      ["quadra que não está na lista", pedidoDaIa({ quadraId: 999999 })],
    ])("resposta inválida: %s", async (_caso, resposta) => {
      iaResponde(resposta);
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 19h" });
      expect(res.status).toBe(503);
      expect(res.body.erro.codigo).toBe("IA_INDISPONIVEL");
      expect(await prisma.reserva.count()).toBe(0);
    });

    it("sem chave (IA desligada)", async () => {
      const desligada = new DesligadaClienteIa();
      jest.spyOn(clienteIa, "interpretarPedidoDeReserva").mockImplementation(() => desligada.interpretarPedidoDeReserva());
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "domingo 19h" });
      expect(res.status).toBe(503);
      expect(res.body.erro.codigo).toBe("IA_INDISPONIVEL");
    });
  });

  describe("limite de uso", () => {
    const pedir = (header: Record<string, string>) => request(app).post(ROTA).set(header).send({ texto: "domingo 19h" });

    it("por usuário: acima do limite, o mesmo 503 da IA fora do ar, sem chamar a IA; outro aluno segue usando", async () => {
      process.env.IA_LIMITE_USUARIO_HORA = "2";
      const espiao = iaResponde(pedidoDaIa());

      expect((await pedir(aluno.header)).status).toBe(200);
      expect((await pedir(aluno.header)).status).toBe(200);
      const barrado = await pedir(aluno.header);

      expect(barrado.status).toBe(503);
      expect(barrado.body.erro.codigo).toBe("IA_INDISPONIVEL");
      expect(espiao).toHaveBeenCalledTimes(2);
      expect(console.warn).toHaveBeenCalledWith("[ia] interpretar reserva falhou: LIMITE");
      expect((await pedir(await headerDoPapel("ALUNO"))).status).toBe(200);
    });

    it("total do dia: vale para todos os alunos somados", async () => {
      process.env.IA_LIMITE_TOTAL_DIA = "1";
      const espiao = iaResponde(pedidoDaIa());

      expect((await pedir(aluno.header)).status).toBe(200);
      expect((await pedir(await headerDoPapel("ALUNO"))).status).toBe(503);
      expect(espiao).toHaveBeenCalledTimes(1);
    });

    it("tentativa que falhou na IA também conta", async () => {
      process.env.IA_LIMITE_USUARIO_HORA = "1";
      const espiao = iaFalha(new ErroIa("TIMEOUT", "x"));

      await pedir(aluno.header);
      await pedir(aluno.header);

      expect(espiao).toHaveBeenCalledTimes(1);
    });

    it("texto inválido (400) não gasta o limite", async () => {
      process.env.IA_LIMITE_USUARIO_HORA = "1";
      iaResponde(pedidoDaIa());

      await request(app).post(ROTA).set(aluno.header).send({ texto: "" });

      expect((await pedir(aluno.header)).status).toBe(200);
    });
  });

  describe("entrada e permissões", () => {
    it.each([
      ["texto vazio", { texto: "   " }],
      ["texto com mais de 300 caracteres", { texto: "a".repeat(301) }],
      ["sem texto", {}],
      ["campo a mais", { texto: "domingo 19h", quadraId: 1 }],
    ])("400 com %s, sem chamar a IA", async (_caso, body) => {
      const espiao = iaResponde(pedidoDaIa());
      const res = await request(app).post(ROTA).set(aluno.header).send(body);
      expect(res.status).toBe(400);
      expect(espiao).not.toHaveBeenCalled();
    });

    it("aceita exatamente 300 caracteres", async () => {
      iaResponde(pedidoDaIa());
      const res = await request(app).post(ROTA).set(aluno.header).send({ texto: "a".repeat(300) });
      expect(res.status).toBe(200);
    });

    it("401 sem token", async () => {
      const res = await request(app).post(ROTA).send({ texto: "domingo 19h" });
      expect(res.status).toBe(401);
    });

    it.each(["ADMIN", "PROFESSOR"] as const)("403 para %s, sem chamar a IA", async (papel) => {
      const espiao = iaResponde(pedidoDaIa());
      const res = await request(app).post(ROTA).set(await headerDoPapel(papel)).send({ texto: "domingo 19h" });
      expect(res.status).toBe(403);
      expect(espiao).not.toHaveBeenCalled();
    });
  });
});
