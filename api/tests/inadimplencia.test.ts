import { resumoFinanceiro, vencimentoDoPeriodo } from "../src/modules/assinaturas/inadimplencia";

// Limites exatos da inadimplência do mensal (tolerância de 5 dias após o início do mês).
// Função pura: recebe o "agora", sem relógio falso.

const d = (iso: string) => new Date(iso);
const menos1ms = (data: Date) => new Date(data.getTime() - 1);

// Contratado em 10/12 às 14:00, só o 1º mês pago:
// mês 2 começa em 10/01 às 14:00 e vence em 15/01 às 14:00.
const ANCORA = d("2026-12-10T14:00:00-03:00");
const INICIO_MES_2 = d("2027-01-10T14:00:00-03:00");
const VENCIMENTO_MES_2 = d("2027-01-15T14:00:00-03:00");

describe("vencimentoDoPeriodo", () => {
  it("é o início do mês + 5 dias", () => {
    expect(vencimentoDoPeriodo(INICIO_MES_2)).toEqual(VENCIMENTO_MES_2);
  });
});

describe("resumoFinanceiro", () => {
  it("antes de o mês 2 começar: em dia, nada em aberto", () => {
    expect(resumoFinanceiro(ANCORA, 1, menos1ms(INICIO_MES_2))).toEqual({
      situacao: "EM_DIA",
      mesesEmAberto: 0,
      vencimentoEmAberto: null,
    });
  });

  it("no início do mês 2: 1 mês em aberto, mas ainda dentro da tolerância", () => {
    expect(resumoFinanceiro(ANCORA, 1, INICIO_MES_2)).toEqual({
      situacao: "EM_DIA",
      mesesEmAberto: 1,
      vencimentoEmAberto: VENCIMENTO_MES_2,
    });
  });

  it("1 ms antes do vencimento: ainda em dia", () => {
    expect(resumoFinanceiro(ANCORA, 1, menos1ms(VENCIMENTO_MES_2)).situacao).toBe("EM_DIA");
  });

  it("exatamente no vencimento: inadimplente", () => {
    expect(resumoFinanceiro(ANCORA, 1, VENCIMENTO_MES_2).situacao).toBe("INADIMPLENTE");
  });

  it("sem pagar, o mês 3 também entra em aberto (a dívida não some)", () => {
    expect(resumoFinanceiro(ANCORA, 1, d("2027-02-10T14:00:00-03:00"))).toEqual({
      situacao: "INADIMPLENTE",
      mesesEmAberto: 2,
      vencimentoEmAberto: VENCIMENTO_MES_2, // o atraso conta do mês mais antigo
    });
  });

  it("depois de pagar o mês 2: em dia de novo", () => {
    expect(resumoFinanceiro(ANCORA, 2, VENCIMENTO_MES_2)).toEqual({
      situacao: "EM_DIA",
      mesesEmAberto: 0,
      vencimentoEmAberto: null,
    });
  });
});
