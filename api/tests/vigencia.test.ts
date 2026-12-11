import {
  adicionarMeses,
  estaVigente,
  fimDaValidade,
  fimDoPeriodo,
  periodosIniciados,
} from "../src/modules/assinaturas/vigencia";

// Limites exatos de validade dos planos. Funções puras: recebem o "agora", sem relógio falso.
// Os horários estão em Brasília (-03:00), como a arena.

const d = (iso: string) => new Date(iso);
const menos1ms = (data: Date) => new Date(data.getTime() - 1);

describe("fimDaValidade (pacote e avulso, dias corridos)", () => {
  const contratacao = d("2026-12-10T14:00:00-03:00");

  it("avulso (30 dias): contratado 10/12 às 14:00 vale até 09/01 às 14:00", () => {
    expect(fimDaValidade(contratacao, 30)).toEqual(d("2027-01-09T14:00:00-03:00"));
  });

  it("pacote de 10 aulas (60 dias): vale até 08/02 às 14:00", () => {
    expect(fimDaValidade(contratacao, 60)).toEqual(d("2027-02-08T14:00:00-03:00"));
  });
});

describe("estaVigente ([inicio, terminaEm))", () => {
  const terminaEm = d("2027-01-09T14:00:00-03:00");

  it("1 ms antes do fim ainda vale", () => {
    expect(estaVigente({ status: "ATIVA", terminaEm }, menos1ms(terminaEm))).toBe(true);
  });

  it("exatamente no fim já não vale (mesmo com status ATIVA, antes do job)", () => {
    expect(estaVigente({ status: "ATIVA", terminaEm }, terminaEm)).toBe(false);
  });

  it("mensal que renova (terminaEm null) vale sempre", () => {
    expect(estaVigente({ status: "ATIVA", terminaEm: null }, d("2040-01-01T00:00:00Z"))).toBe(true);
  });

  it("ENCERRADA não vale", () => {
    expect(estaVigente({ status: "ENCERRADA", terminaEm: null }, d("2026-01-01T00:00:00Z"))).toBe(false);
  });
});

describe("adicionarMeses (mensal: mesmo dia e hora no relógio de Brasília)", () => {
  it("vira o ano: 10/12/2026 -> 10/01/2027, mantendo a hora", () => {
    expect(adicionarMeses(d("2026-12-10T14:00:00-03:00"), 1)).toEqual(d("2027-01-10T14:00:00-03:00"));
  });

  it("12 meses depois cai no mesmo dia do ano seguinte", () => {
    expect(adicionarMeses(d("2026-12-10T14:00:00-03:00"), 12)).toEqual(d("2027-12-10T14:00:00-03:00"));
  });

  it("dia 31 vira o último dia de fevereiro e volta ao 31 (âncora fixa, sem escorregar)", () => {
    const ancora = d("2027-01-31T09:30:00.250-03:00");
    expect(adicionarMeses(ancora, 1)).toEqual(d("2027-02-28T09:30:00.250-03:00"));
    expect(adicionarMeses(ancora, 2)).toEqual(d("2027-03-31T09:30:00.250-03:00"));
    expect(adicionarMeses(ancora, 3)).toEqual(d("2027-04-30T09:30:00.250-03:00"));
  });

  it("ano bissexto: 31/01/2028 -> 29/02/2028", () => {
    expect(adicionarMeses(d("2028-01-31T10:00:00-03:00"), 1)).toEqual(d("2028-02-29T10:00:00-03:00"));
  });

  it("usa o dia de Brasília, não o de UTC (31/12 às 23:30 em Brasília já é 01/01 em UTC)", () => {
    expect(adicionarMeses(d("2026-12-31T23:30:00-03:00"), 1)).toEqual(d("2027-01-31T23:30:00-03:00"));
  });
});

describe("periodosIniciados (quantos meses do mensal já começaram)", () => {
  const ancora = d("2027-01-31T10:00:00-03:00");
  const inicioMes2 = fimDoPeriodo(ancora, 1); // 28/02 às 10:00

  it("antes da contratação: 0", () => {
    expect(periodosIniciados(ancora, menos1ms(ancora))).toBe(0);
  });

  it("exatamente na contratação: 1", () => {
    expect(periodosIniciados(ancora, ancora)).toBe(1);
  });

  it("1 ms antes do mês 2: ainda 1", () => {
    expect(inicioMes2).toEqual(d("2027-02-28T10:00:00-03:00"));
    expect(periodosIniciados(ancora, menos1ms(inicioMes2))).toBe(1);
  });

  it("exatamente no início do mês 2: 2", () => {
    expect(periodosIniciados(ancora, inicioMes2)).toBe(2);
  });

  it("no início do mês 3 (31/03): 3", () => {
    expect(periodosIniciados(ancora, d("2027-03-31T10:00:00-03:00"))).toBe(3);
  });
});
