import { describe, expect, it } from "vitest";
import { ErroApi, mensagemDoErro } from "../api/cliente";
import { erroDoEmail, separarErros } from "./validacao";

describe("erroDoEmail", () => {
  it.each(["ana@exemplo.com", "ana.b+1@mail.exemplo.com.br", "  ana@exemplo.com  "])("aceita %s", (email) => {
    expect(erroDoEmail(email)).toBeUndefined();
  });

  it.each(["semplano@com", "semplano", "@exemplo.com", "ana@", "ana@exemplo.", "ana@.com", "ana@a..com", "a na@exemplo.com"])(
    "recusa %s",
    (email) => {
      expect(erroDoEmail(email)).toMatch(/E-mail inválido/);
    },
  );

  it("vazio pede para informar", () => {
    expect(erroDoEmail("  ")).toBe("Informe o e-mail.");
  });
});

describe("separarErros", () => {
  const validacao = (detalhes: { campo: string; mensagem: string }[]) => new ErroApi(400, "VALIDACAO", "Dados inválidos", detalhes);

  it("campo da tela vai para o campo (só a primeira mensagem); o resto vai para o aviso", () => {
    const erro = validacao([
      { campo: "nome", mensagem: "nome curto" },
      { campo: "nome", mensagem: "outra do nome" },
      { campo: "outro", mensagem: "campo desconhecido" },
    ]);
    expect(separarErros(erro, ["nome"])).toEqual({ porCampo: { nome: "Nome curto" }, geral: "Campo desconhecido" });
  });

  it("erro sem detalhes vira aviso geral, e sem erro não há nada", () => {
    expect(separarErros(new ErroApi(409, "X", "Já existe"), ["nome"])).toEqual({ porCampo: {}, geral: "Já existe" });
    expect(separarErros(null, ["nome"])).toEqual({ porCampo: {}, geral: null });
  });

  it("mensagemDoErro usa os detalhes no lugar de 'Dados inválidos'", () => {
    expect(mensagemDoErro(validacao([{ campo: "dia", mensagem: "dia inválido" }]))).toBe("Dia inválido");
  });
});
