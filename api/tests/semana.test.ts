import {
  HORAS_ABERTAS_POR_DIA,
  percentualDeOcupacao,
  semanaAnterior,
  textoDeTemplate,
} from "../src/modules/relatorios/resumoSemanal";
import type { NumerosResumoSemanal } from "../src/modules/ia/cliente/ClienteIa";

// Regras puras do resumo semanal: limites exatos da semana (relógio de Brasília) e template.

describe("semanaAnterior", () => {
  it("numa terça, é a semana de segunda a domingo anterior", () => {
    const semana = semanaAnterior(new Date("2026-12-15T14:00:00-03:00"));
    expect(semana).toEqual({
      primeiroDia: "2026-12-07",
      ultimoDia: "2026-12-13",
      inicio: new Date("2026-12-07T00:00:00-03:00"),
      fim: new Date("2026-12-14T00:00:00-03:00"),
    });
  });

  it("na segunda 00:00 exata, a semana que acabou de terminar já conta", () => {
    const semana = semanaAnterior(new Date("2026-12-14T00:00:00-03:00"));
    expect(semana.primeiroDia).toBe("2026-12-07");
    expect(semana.fim).toEqual(new Date("2026-12-14T00:00:00-03:00"));
  });

  it("no domingo 23:59:59.999, ainda é a semana anterior à atual", () => {
    const semana = semanaAnterior(new Date("2026-12-13T23:59:59.999-03:00"));
    expect(semana.primeiroDia).toBe("2026-11-30");
    expect(semana.ultimoDia).toBe("2026-12-06");
  });

  it("usa o dia de Brasília: segunda 01:00 UTC ainda é domingo em Brasília", () => {
    const semana = semanaAnterior(new Date("2026-12-14T01:00:00Z")); // domingo 22h em Brasília
    expect(semana.primeiroDia).toBe("2026-11-30");
  });
});

describe("ocupação", () => {
  it("a arena fica aberta 16 horas por dia (7h às 23h, premissa fictícia)", () => {
    expect(HORAS_ABERTAS_POR_DIA).toBe(16);
  });

  it("calcula o percentual com 1 casa e devolve 0 sem quadras", () => {
    expect(percentualDeOcupacao(3, 112)).toBe(2.7);
    expect(percentualDeOcupacao(112, 112)).toBe(100);
    expect(percentualDeOcupacao(0, 0)).toBe(0);
  });
});

describe("textoDeTemplate", () => {
  const numeros: NumerosResumoSemanal = {
    periodo: { inicio: "2026-12-07", fim: "2026-12-13" },
    reservas: { total: 12, porStatus: {} },
    ocupacao: { horasOcupadas: 30, horasDisponiveis: 336, percentual: 8.9, horarioFuncionamento: "07:00-23:00" },
    noShows: 1,
    receita: { reservas: "1200.00", mensalidades: "300.00", reembolsos: "50.00", liquida: "1450.00" },
    inadimplentes: { quantidade: 2, valorEmAberto: "360.00" },
  };

  it("escreve os números em português, com reais no formato brasileiro", () => {
    expect(textoDeTemplate(numeros)).toBe(
      "Semana de 07/12 a 13/12: 12 reservas, 1 no-show e ocupação de 8,9%. " +
        "Receita líquida de R$ 1.450,00 (R$ 1.200,00 em reservas, R$ 300,00 em mensalidades e R$ 50,00 de reembolsos). " +
        "2 alunos inadimplentes, com R$ 360,00 em aberto.",
    );
  });

  it("fala que não há inadimplentes quando a lista está vazia", () => {
    const texto = textoDeTemplate({ ...numeros, inadimplentes: { quantidade: 0, valorEmAberto: "0.00" } });
    expect(texto).toContain("Nenhum aluno inadimplente.");
  });
});
