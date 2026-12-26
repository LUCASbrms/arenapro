import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { clienteIa } from "../src/modules/ia/cliente";
import { ErroIa, type NumerosResumoSemanal } from "../src/modules/ia/cliente/ClienteIa";
import { DesligadaClienteIa } from "../src/modules/ia/cliente/DesligadaClienteIa";
import { semanaAnterior, textoDeTemplate } from "../src/modules/relatorios/resumoSemanal";
import { limparCacheDoResumo } from "../src/modules/relatorios/cacheResumo";
import { limparLimitesDaIa } from "../src/modules/ia/limiteIa";
import { instanteEmSaoPaulo, somarDias } from "../src/lib/fuso";
import { headerDoPapel, usuarioDoPapel } from "./helpers/auth";
import { assinaturaNoBanco, mesesAtras } from "./helpers/assinaturas";

// GET /relatorios/resumo-semanal: números calculados do banco + texto da IA (simulada)
// ou de template. Cenário montado na última semana completa (semanaAnterior(agora)).

const ROTA = "/relatorios/resumo-semanal";
const UMA_HORA = 60 * 60 * 1000;

const semana = semanaAnterior(new Date());

// "n dias depois da segunda da semana passada, às h horas" (relógio de Brasília).
function naSemana(dias: number, hora: number) {
  const [ano, mes, dia] = somarDias(semana.primeiroDia, dias).split("-").map(Number);
  return instanteEmSaoPaulo(ano, mes, dia, hora);
}

async function reservaPaga(
  quadraId: number,
  clienteId: number,
  inicio: Date,
  status: "REALIZADA" | "NO_SHOW" | "CANCELADA" | "CONFIRMADA",
  pagamento: { status: "PAGO" | "ESTORNADO_PARCIAL"; valorReembolsado?: string } = { status: "PAGO" },
) {
  const reserva = await prisma.reserva.create({
    data: { quadraId, clienteId, inicio, fim: new Date(inicio.getTime() + UMA_HORA), status, valor: "100.00", expiraEm: inicio },
  });
  await prisma.pagamento.create({
    data: {
      reservaId: reserva.id,
      valor: "100.00",
      status: pagamento.status,
      pagoEm: new Date(inicio.getTime() - 24 * UMA_HORA),
      estornadoEm: pagamento.valorReembolsado ? new Date(inicio.getTime() - 12 * UMA_HORA) : null,
      valorReembolsado: pagamento.valorReembolsado ?? null,
    },
  });
  return reserva;
}

let aluno: Awaited<ReturnType<typeof usuarioDoPapel>>;
let inadimplente: Awaited<ReturnType<typeof usuarioDoPapel>>;
let admin: Record<string, string>;
let valorMensal1x: string;
let valorMensal2x: string;

beforeEach(async () => {
  limparLimitesDaIa();
  limparCacheDoResumo(); // o cache vive na memória do processo: um teste não pode ver o texto do outro
  jest.spyOn(console, "warn").mockImplementation(() => {});
  admin = await headerDoPapel("ADMIN");
  aluno = await usuarioDoPapel("ALUNO");
  inadimplente = await usuarioDoPapel("ALUNO");
  const professor = await usuarioDoPapel("PROFESSOR");
  const quadra = await prisma.quadra.create({ data: { nome: "Quadra Resumo", modalidades: ["BEACH_TENNIS"] } });

  // Semana passada: terça 19h REALIZADA, terça 20h NO_SHOW, quarta 19h CANCELADA com 50% de reembolso
  // (pagamentos feitos 1 dia antes do jogo: segunda e terça, ainda dentro da semana).
  await reservaPaga(quadra.id, aluno.usuario.id, naSemana(1, 19), "REALIZADA");
  await reservaPaga(quadra.id, aluno.usuario.id, naSemana(1, 20), "NO_SHOW");
  await reservaPaga(quadra.id, aluno.usuario.id, naSemana(2, 19), "CANCELADA", {
    status: "ESTORNADO_PARCIAL",
    valorReembolsado: "50.00",
  });
  // Fora da semana (semana atual/futuro): não conta.
  await reservaPaga(quadra.id, aluno.usuario.id, naSemana(9, 19), "CONFIRMADA");

  // Turma ativa desde 30 dias atrás (sábado 9h): 1 hora de aula na semana.
  await prisma.turma.create({
    data: {
      modalidade: "BEACH_TENNIS",
      professorId: professor.usuario.id,
      quadraId: quadra.id,
      diaSemana: 6,
      hora: 9,
      capacidade: 8,
      vigenteDesde: new Date(semana.inicio.getTime() - 30 * 24 * UMA_HORA),
    },
  });

  // Mensalidade paga na semana (em dia) e um aluno inadimplente (mês 2 vencido).
  const emDia = await assinaturaNoBanco(aluno.usuario.id, "MENSAL_1X", { inicio: semana.inicio });
  valorMensal1x = emDia.valor.toFixed(2);
  await prisma.pagamento.create({
    data: { periodoId: emDia.periodos[0].id, valor: emDia.valor, status: "PAGO", pagoEm: naSemana(0, 10) },
  });
  const devendo = await assinaturaNoBanco(inadimplente.usuario.id, "MENSAL_2X", { inicio: mesesAtras(1, 10) });
  valorMensal2x = devendo.valor.toFixed(2);
});

afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.IA_LIMITE_TOTAL_DIA;
});

describe("GET /relatorios/resumo-semanal", () => {
  it("calcula os números da última semana completa no banco", async () => {
    const res = await request(app).get(ROTA).set(admin);

    expect(res.status).toBe(200);
    expect(res.body.periodo).toEqual({ inicio: semana.inicio.toISOString(), fim: semana.fim.toISOString() });
    const numeros = res.body.numeros as NumerosResumoSemanal;
    expect(numeros.periodo).toEqual({ inicio: semana.primeiroDia, fim: semana.ultimoDia });
    expect(numeros.reservas).toEqual({
      total: 3,
      porStatus: { PENDENTE: 0, CONFIRMADA: 0, CANCELADA: 1, NO_SHOW: 1, REALIZADA: 1, EXPIRADA: 0 },
    });
    expect(numeros.noShows).toBe(1);
    // 2h de reservas (REALIZADA + NO_SHOW; a CANCELADA libera) + 1h de aula; 1 quadra x 7 dias x 16h
    expect(numeros.ocupacao).toEqual({
      horasOcupadas: 3,
      horasDisponiveis: 112,
      percentual: 2.7,
      horarioFuncionamento: "07:00-23:00",
    });
    const mensalidades = Number(valorMensal1x);
    expect(numeros.receita).toEqual({
      reservas: "300.00",
      mensalidades: valorMensal1x,
      reembolsos: "50.00",
      liquida: (300 + mensalidades - 50).toFixed(2),
    });
    expect(numeros.inadimplentes).toEqual({ quantidade: 1, valorEmAberto: valorMensal2x });
  });

  it("job parado (API dormindo): conta o status efetivo, sem gravar no banco", async () => {
    const quadra = await prisma.quadra.findFirstOrThrow();
    // Ainda CONFIRMADA e PENDENTE no banco, mas já são REALIZADA e EXPIRADA pela regra.
    // Segunda às 10h e 11h: mais de 24h antes de qualquer momento da semana atual.
    await reservaPaga(quadra.id, aluno.usuario.id, naSemana(0, 10), "CONFIRMADA");
    const inicio = naSemana(0, 11);
    await prisma.reserva.create({
      data: { quadraId: quadra.id, clienteId: aluno.usuario.id, inicio, fim: naSemana(0, 12), valor: "100.00", expiraEm: inicio },
    });

    const res = await request(app).get(ROTA).set(admin);

    expect(res.body.numeros.reservas).toEqual({
      total: 5,
      porStatus: { PENDENTE: 0, CONFIRMADA: 0, CANCELADA: 1, NO_SHOW: 1, REALIZADA: 2, EXPIRADA: 1 },
    });
    expect(await prisma.reserva.count({ where: { status: "PENDENTE" } })).toBe(1); // GET não escreve
  });

  it("com IA: usa o texto da IA e manda para ela só os números agregados", async () => {
    const espiao = jest
      .spyOn(clienteIa, "escreverResumoSemanal")
      .mockResolvedValue({ texto: "Semana tranquila, com um no-show e um aluno inadimplente." });

    const res = await request(app).get(ROTA).set(admin);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      texto: "Semana tranquila, com um no-show e um aluno inadimplente.",
      geradoPorIa: true,
    });
    // a IA recebeu exatamente os números da resposta, sem nenhum dado pessoal
    const enviado = espiao.mock.calls[0][0];
    expect(enviado).toEqual(res.body.numeros);
    const json = JSON.stringify(enviado);
    for (const pessoa of [aluno.usuario, inadimplente.usuario]) {
      expect(json).not.toContain(pessoa.nome);
      expect(json).not.toContain(pessoa.email);
    }
    expect(json).not.toContain("@");
  });

  it.each([
    ["IA desligada (sem chave)", () => new DesligadaClienteIa().escreverResumoSemanal()],
    ["timeout", () => Promise.reject(new ErroIa("TIMEOUT", "x"))],
    ["recusa", () => Promise.reject(new ErroIa("RECUSA", "x"))],
    ["erro inesperado", () => Promise.reject(new Error("qualquer coisa"))],
    ["resposta inválida", () => Promise.resolve({ texto: "" })],
    ["campo a mais", () => Promise.resolve({ texto: "ok", nota: 10 })],
    ["texto longo demais", () => Promise.resolve({ texto: "a".repeat(1201) })],
  ])("sem IA (%s): números + texto de template, nunca 500", async (_caso, comportamento) => {
    jest.spyOn(clienteIa, "escreverResumoSemanal").mockImplementation(comportamento);

    const res = await request(app).get(ROTA).set(admin);

    expect(res.status).toBe(200);
    expect(res.body.geradoPorIa).toBe(false);
    expect(res.body.texto).toBe(textoDeTemplate(res.body.numeros));
    expect(res.body.numeros.reservas.total).toBe(3);
  });

  describe("cache do texto da IA", () => {
    it("mesma semana e mesmos números: a segunda chamada não chama a IA", async () => {
      const espiao = jest.spyOn(clienteIa, "escreverResumoSemanal").mockResolvedValue({ texto: "Texto da IA." });

      const primeira = await request(app).get(ROTA).set(admin);
      const segunda = await request(app).get(ROTA).set(admin);

      expect(espiao).toHaveBeenCalledTimes(1);
      expect(segunda.body).toEqual(primeira.body);
      expect(segunda.body).toMatchObject({ texto: "Texto da IA.", geradoPorIa: true });
    });

    it("se um número muda, chama a IA de novo com os números novos", async () => {
      const espiao = jest
        .spyOn(clienteIa, "escreverResumoSemanal")
        .mockResolvedValueOnce({ texto: "Três reservas." })
        .mockResolvedValueOnce({ texto: "Quatro reservas." });
      await request(app).get(ROTA).set(admin);

      const quadra = await prisma.quadra.findFirstOrThrow();
      await reservaPaga(quadra.id, aluno.usuario.id, naSemana(3, 19), "REALIZADA");
      const res = await request(app).get(ROTA).set(admin);

      expect(espiao).toHaveBeenCalledTimes(2);
      expect(res.body.numeros.reservas.total).toBe(4);
      expect(res.body.texto).toBe("Quatro reservas.");
    });

    it.each([
      ["erro da IA", () => Promise.reject(new ErroIa("TIMEOUT", "x"))],
      ["resposta inválida", () => Promise.resolve({ texto: "" })],
    ])("falha não fica guardada (%s): a próxima chamada tenta a IA de novo", async (_caso, falha) => {
      const espiao = jest
        .spyOn(clienteIa, "escreverResumoSemanal")
        .mockImplementationOnce(falha)
        .mockResolvedValueOnce({ texto: "Agora a IA respondeu." });

      const primeira = await request(app).get(ROTA).set(admin);
      const segunda = await request(app).get(ROTA).set(admin);

      expect(primeira.body.geradoPorIa).toBe(false);
      expect(segunda.body).toMatchObject({ texto: "Agora a IA respondeu.", geradoPorIa: true });
      expect(espiao).toHaveBeenCalledTimes(2);
    });
  });

  describe("limite de uso da IA", () => {
    it("acima do limite: números normais com o texto automático, sem chamar a IA", async () => {
      process.env.IA_LIMITE_TOTAL_DIA = "0";
      const espiao = jest.spyOn(clienteIa, "escreverResumoSemanal");

      const res = await request(app).get(ROTA).set(admin);

      expect(res.status).toBe(200);
      expect(res.body.geradoPorIa).toBe(false);
      expect(res.body.texto).toBe(textoDeTemplate(res.body.numeros));
      expect(espiao).not.toHaveBeenCalled();
    });

    it("texto do cache não gasta o limite e continua valendo depois que ele acaba", async () => {
      process.env.IA_LIMITE_TOTAL_DIA = "1";
      jest.spyOn(clienteIa, "escreverResumoSemanal").mockResolvedValue({ texto: "Texto da IA." });

      await request(app).get(ROTA).set(admin);
      const segunda = await request(app).get(ROTA).set(admin);

      expect(segunda.body).toMatchObject({ texto: "Texto da IA.", geradoPorIa: true });
    });
  });

  it("401 sem token e 403 para ALUNO e PROFESSOR, sem chamar a IA", async () => {
    const espiao = jest.spyOn(clienteIa, "escreverResumoSemanal");
    expect((await request(app).get(ROTA)).status).toBe(401);
    expect((await request(app).get(ROTA).set(aluno.header)).status).toBe(403);
    expect((await request(app).get(ROTA).set(await headerDoPapel("PROFESSOR"))).status).toBe(403);
    expect(espiao).not.toHaveBeenCalled();
  });
});
