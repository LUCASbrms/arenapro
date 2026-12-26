import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";
import { modoDemoLigado } from "../src/middlewares/bloquearCadastroNaDemo";
import { usuarioDoPapel } from "./helpers/auth";

// MODO_DEMO: com true, ninguém se cadastra (nenhum dado real entra numa demo pública).

const novoUsuario = { nome: "Ana Teste", email: "ana@teste.dev", senha: "senha-forte-123" };
const valorOriginal = process.env.MODO_DEMO;

afterEach(() => {
  if (valorOriginal === undefined) delete process.env.MODO_DEMO;
  else process.env.MODO_DEMO = valorOriginal;
});

describe("modoDemoLigado", () => {
  it.each([
    ["true", true],
    [" TRUE ", true],
    ["false", false],
    ["", false],
    [undefined, false],
  ])("%p -> %p", (valor, esperado) => {
    delete process.env.MODO_DEMO;
    expect(modoDemoLigado(valor)).toBe(esperado);
  });
});

describe("POST /auth/cadastro com MODO_DEMO", () => {
  it("ligado: 403 com código e mensagem claros, e nada é gravado", async () => {
    process.env.MODO_DEMO = "true";

    const res = await request(app).post("/auth/cadastro").send(novoUsuario);

    expect(res.status).toBe(403);
    expect(res.body.erro.codigo).toBe("CADASTRO_DESATIVADO_NA_DEMO");
    expect(res.body.erro.mensagem).toMatch(/desativado nesta demonstração.*contas de exemplo/);
    expect(await prisma.usuario.count()).toBe(0);
  });

  it("ligado: responde 403 antes de validar ou de dizer se o e-mail existe", async () => {
    process.env.MODO_DEMO = "true";
    const { usuario } = await usuarioDoPapel("ALUNO");

    const invalido = await request(app).post("/auth/cadastro").send({ nome: "A" });
    const existente = await request(app).post("/auth/cadastro").send({ ...novoUsuario, email: usuario.email });

    expect([invalido.status, existente.status]).toEqual([403, 403]);
  });

  it("ligado: quem já tem conta continua entrando", async () => {
    await request(app).post("/auth/cadastro").send(novoUsuario);
    process.env.MODO_DEMO = "true";

    const res = await request(app).post("/auth/login").send({ email: novoUsuario.email, senha: novoUsuario.senha });

    expect(res.status).toBe(200);
  });

  it.each([["ausente", undefined], ["false", "false"]])("desligado (%s): cadastra normalmente", async (_caso, valor) => {
    if (valor === undefined) delete process.env.MODO_DEMO;
    else process.env.MODO_DEMO = valor;

    const res = await request(app).post("/auth/cadastro").send(novoUsuario);

    expect(res.status).toBe(201);
    expect(await prisma.usuario.count()).toBe(1);
  });
});
