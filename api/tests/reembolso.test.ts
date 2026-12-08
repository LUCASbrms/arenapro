import { calcularReembolso, DUAS_HORAS_EM_MS, VINTE_QUATRO_HORAS_EM_MS } from "../src/modules/reservas/reembolso";

// Testes de unidade da regra de reembolso por faixa de antecedência.
// A função recebe o "agora", então os limites exatos são testados sem relógio falso.

const INICIO = new Date("2030-03-10T19:00:00-03:00");
const antesDoInicio = (ms: number) => new Date(INICIO.getTime() - ms);

describe("calcularReembolso", () => {
  it.each([
    ["48h antes", 2 * VINTE_QUATRO_HORAS_EM_MS, 100, "100.00"],
    ["exatamente 24h antes", VINTE_QUATRO_HORAS_EM_MS, 100, "100.00"],
    ["24h - 1ms antes", VINTE_QUATRO_HORAS_EM_MS - 1, 50, "50.00"],
    ["5h antes", 5 * 60 * 60 * 1000, 50, "50.00"],
    ["exatamente 2h antes", DUAS_HORAS_EM_MS, 50, "50.00"],
    ["2h - 1ms antes", DUAS_HORAS_EM_MS - 1, 0, "0.00"],
    ["1ms antes", 1, 0, "0.00"],
  ])("%s -> %i%%", (_descricao, antecedencia, percentual, valor) => {
    expect(calcularReembolso("100.00", INICIO, antesDoInicio(antecedencia))).toEqual({ percentual, valor });
  });

  it("calcula em Decimal e corta os centavos para baixo (50% de 99.99 = 49.99)", () => {
    expect(calcularReembolso("99.99", INICIO, antesDoInicio(DUAS_HORAS_EM_MS))).toEqual({
      percentual: 50,
      valor: "49.99",
    });
  });
});
