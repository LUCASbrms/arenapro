import { describe, expect, it } from "vitest";
import { assinaturaFicticia, planosFicticios } from "../testes/servidor";
import { descricaoDoPlano, precoDoPlano, textoDaValidade, textoDoFinanceiro } from "./textos";

describe("textos do plano", () => {
  it("descrição e preço: mensal por mês, pacote com validade", () => {
    const [avulso, mensal] = planosFicticios;
    expect(descricaoDoPlano(avulso)).toBe("1 aula para usar em 30 dias.");
    expect(precoDoPlano(avulso)).toMatch(/^R\$\s40,00$/);
    expect(descricaoDoPlano(mensal)).toMatch(/^4 aulas por mês/);
    expect(precoDoPlano(mensal)).toMatch(/^R\$\s120,00 por mês$/);
  });

  it("validade: renova, cancelado ou pacote (data de Brasília)", () => {
    expect(textoDaValidade(assinaturaFicticia)).toMatch(/^Renova todo mês/);
    expect(
      textoDaValidade({ ...assinaturaFicticia, renovaAutomaticamente: false, terminaEm: "2027-01-21T13:00:00.000Z" }),
    ).toMatch(/^Cancelado: vale até .*21\/01 e não renova\.$/);
    expect(
      textoDaValidade({
        ...assinaturaFicticia,
        plano: { ...assinaturaFicticia.plano, tipo: "PACOTE" },
        terminaEm: "2027-02-19T02:00:00.000Z", // 23:00 de 18/02 em Brasília
      }),
    ).toMatch(/18\/02/);
  });

  it("mensalidade: em dia, em aberto dentro da tolerância e atrasada", () => {
    expect(textoDoFinanceiro({ situacao: "EM_DIA", mesesEmAberto: 0, valorEmAberto: "0.00", vencimentoEmAberto: null })).toEqual({
      tom: "ok",
      texto: "Mensalidade em dia.",
    });

    const emAberto = textoDoFinanceiro({
      situacao: "EM_DIA",
      mesesEmAberto: 1,
      valorEmAberto: "120.00",
      vencimentoEmAberto: "2026-12-26T13:00:00.000Z",
    });
    expect(emAberto.tom).toBe("atencao");
    expect(emAberto.texto).toMatch(/1 mês em aberto .*Pague até .*26\/12/);

    const atrasada = textoDoFinanceiro({
      situacao: "INADIMPLENTE",
      mesesEmAberto: 2,
      valorEmAberto: "400.00",
      vencimentoEmAberto: "2026-11-20T13:00:00.000Z",
    });
    expect(atrasada.tom).toBe("atraso");
    expect(atrasada.texto).toMatch(/atrasada: 2 meses em aberto \(R\$\s400,00\), vencida desde .*20\/11/);
  });
});
