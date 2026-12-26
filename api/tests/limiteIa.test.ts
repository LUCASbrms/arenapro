import {
  consumirLimiteDaIa,
  lerLimite,
  limparLimitesDaIa,
  LIMITE_TOTAL_DIA_PADRAO,
  LIMITE_USUARIO_HORA_PADRAO,
} from "../src/modules/ia/limiteIa";

// Regras do limite da IA nos instantes exatos, sem relógio falso (a função recebe o "agora").
// As rotas são testadas em iaInterpretar.test.ts e resumoSemanal.test.ts.

const MEIO_DIA = new Date("2030-03-10T12:00:00-03:00");
const UMA_HORA = 60 * 60 * 1000;
const depois = (ms: number) => new Date(MEIO_DIA.getTime() + ms);

// Tenta usar a IA: true se passou, false se o limite barrou.
function usar(usuarioId: number, agora: Date, usuarioHora = "2", totalDia = "100") {
  try {
    consumirLimiteDaIa(usuarioId, agora, { IA_LIMITE_USUARIO_HORA: usuarioHora, IA_LIMITE_TOTAL_DIA: totalDia });
    return true;
  } catch (erro) {
    expect(erro).toMatchObject({ name: "ErroIa", motivo: "LIMITE" });
    return false;
  }
}

beforeEach(limparLimitesDaIa);

describe("lerLimite", () => {
  it.each([
    ["número", "25", 25],
    ["com espaços", " 25 ", 25],
    ["zero (desliga)", "0", 0],
    ["ausente", undefined, 10],
    ["vazio", "", 10],
    ["texto", "dez", 10],
    ["negativo", "-1", 10],
    ["decimal", "1.5", 10],
  ])("%s", (_caso, valor, esperado) => {
    expect(lerLimite(valor, 10)).toBe(esperado);
  });
});

describe("limite por usuário por hora", () => {
  it("barra o pedido seguinte ao último permitido, sem afetar outro usuário", () => {
    expect([usar(1, MEIO_DIA), usar(1, MEIO_DIA), usar(1, MEIO_DIA)]).toEqual([true, true, false]);
    expect(usar(2, MEIO_DIA)).toBe(true);
  });

  it("janela deslizante: 1ms antes de completar 1 hora ainda barra; exatamente 1 hora depois libera", () => {
    usar(1, MEIO_DIA);
    usar(1, depois(UMA_HORA / 2));

    expect(usar(1, depois(UMA_HORA - 1))).toBe(false);
    expect(usar(1, depois(UMA_HORA))).toBe(true); // só o primeiro uso saiu da janela
    expect(usar(1, depois(UMA_HORA))).toBe(false);
  });

  it("a virada do dia não zera a janela de 1 hora", () => {
    const antesDaMeiaNoite = new Date("2030-03-10T23:59:00-03:00");
    const depoisDaMeiaNoite = new Date("2030-03-11T00:01:00-03:00");
    usar(1, antesDaMeiaNoite);
    usar(1, antesDaMeiaNoite);

    expect(usar(1, depoisDaMeiaNoite)).toBe(false);
  });
});

describe("limite total por dia", () => {
  it("soma todos os usuários; um pedido barrado não conta", () => {
    expect(usar(1, MEIO_DIA, "1", "2")).toBe(true);
    expect(usar(1, MEIO_DIA, "1", "2")).toBe(false); // barrado pelo limite por usuário
    expect(usar(2, MEIO_DIA, "1", "2")).toBe(true); // ainda cabia 1 no dia
    expect(usar(3, MEIO_DIA, "1", "2")).toBe(false); // total do dia atingido
  });

  it("zera à meia-noite de Brasília (não à meia-noite UTC)", () => {
    const as2359 = new Date("2030-03-10T23:59:59.999-03:00"); // já é dia 11 em UTC
    usar(1, MEIO_DIA, "5", "1");

    expect(usar(2, as2359, "5", "1")).toBe(false);
    expect(usar(2, new Date("2030-03-11T00:00:00-03:00"), "5", "1")).toBe(true);
  });
});

it("0 em qualquer um dos limites barra tudo", () => {
  expect(usar(1, MEIO_DIA, "0", "30")).toBe(false);
  expect(usar(1, MEIO_DIA, "10", "0")).toBe(false);
});

it("sem variáveis, valem os padrões: 10 por usuário por hora e 30 por dia", () => {
  expect([LIMITE_USUARIO_HORA_PADRAO, LIMITE_TOTAL_DIA_PADRAO]).toEqual([10, 30]);
  for (const usuarioId of [1, 2, 3]) {
    for (let i = 0; i < 10; i += 1) consumirLimiteDaIa(usuarioId, MEIO_DIA, {});
    if (usuarioId === 1) expect(() => consumirLimiteDaIa(1, MEIO_DIA, {})).toThrow("por usuário");
  }
  expect(() => consumirLimiteDaIa(4, MEIO_DIA, {})).toThrow("diário");
});
