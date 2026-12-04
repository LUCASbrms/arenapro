import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../src/app";
import { prisma } from "../src/lib/prisma";

// Dados fictícios
const novoUsuario = { nome: "Ana Teste", email: "ana@teste.dev", senha: "senha-forte-123" };

async function cadastrarELogar() {
  await request(app).post("/auth/cadastro").send(novoUsuario);
  const res = await request(app)
    .post("/auth/login")
    .send({ email: novoUsuario.email, senha: novoUsuario.senha });
  return res.body.token as string;
}

describe("POST /auth/cadastro", () => {
  it("cria o usuário como ALUNO e retorna 201 sem a senha", async () => {
    const res = await request(app).post("/auth/cadastro").send(novoUsuario);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ nome: "Ana Teste", email: "ana@teste.dev", papel: "ALUNO" });
    expect(res.body).not.toHaveProperty("senha");
    expect(res.body).not.toHaveProperty("senhaHash");
  });

  it("salva a senha como hash, nunca em texto puro", async () => {
    await request(app).post("/auth/cadastro").send(novoUsuario);

    const noBanco = await prisma.usuario.findUnique({ where: { email: novoUsuario.email } });
    expect(noBanco?.senhaHash).not.toBe(novoUsuario.senha);
    expect(noBanco?.senhaHash).toMatch(/^\$2[aby]\$10\$/); // formato de hash bcrypt, custo 10
  });

  it("normaliza o e-mail (espaços e maiúsculas)", async () => {
    const res = await request(app)
      .post("/auth/cadastro")
      .send({ ...novoUsuario, email: "  Ana@Teste.DEV " });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe("ana@teste.dev");
  });

  it("retorna 400 se tentar escolher o papel", async () => {
    const res = await request(app).post("/auth/cadastro").send({ ...novoUsuario, papel: "ADMIN" });

    expect(res.status).toBe(400);
    expect(await prisma.usuario.count()).toBe(0);
  });

  it("retorna 400 com dados inválidos", async () => {
    const res = await request(app)
      .post("/auth/cadastro")
      .send({ nome: "A", email: "nao-e-email", senha: "curta" });

    expect(res.status).toBe(400);
    const campos = res.body.erro.detalhes.map((d: { campo: string }) => d.campo);
    expect(campos).toEqual(expect.arrayContaining(["nome", "email", "senha"]));
  });

  it("retorna 400 para senha acima de 72 bytes", async () => {
    const res = await request(app)
      .post("/auth/cadastro")
      .send({ ...novoUsuario, senha: "a".repeat(73) });

    expect(res.status).toBe(400);
  });

  it("retorna 409 para e-mail já cadastrado, mesmo com maiúsculas diferentes", async () => {
    await request(app).post("/auth/cadastro").send(novoUsuario);

    const res = await request(app)
      .post("/auth/cadastro")
      .send({ ...novoUsuario, email: "ANA@teste.dev" });

    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe("EMAIL_EM_USO");
  });
});

describe("POST /auth/login", () => {
  beforeEach(async () => {
    await request(app).post("/auth/cadastro").send(novoUsuario);
  });

  it("retorna 200 com token e usuário (sem a senha)", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: novoUsuario.email, senha: novoUsuario.senha });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.usuario).toMatchObject({ email: "ana@teste.dev", papel: "ALUNO" });
    expect(res.body.usuario).not.toHaveProperty("senhaHash");
  });

  it("aceita o e-mail com maiúsculas", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: "ANA@TESTE.DEV", senha: novoUsuario.senha });

    expect(res.status).toBe(200);
  });

  it("retorna 401 genérico para senha errada e para e-mail inexistente", async () => {
    const senhaErrada = await request(app)
      .post("/auth/login")
      .send({ email: novoUsuario.email, senha: "senha-errada" });
    const emailInexistente = await request(app)
      .post("/auth/login")
      .send({ email: "ninguem@teste.dev", senha: novoUsuario.senha });

    expect(senhaErrada.status).toBe(401);
    expect(emailInexistente.status).toBe(401);
    // As duas respostas são idênticas: não revelam qual dado está errado
    expect(senhaErrada.body).toEqual(emailInexistente.body);
    expect(senhaErrada.body.erro.mensagem).toBe("E-mail ou senha inválidos");
  });

  it("retorna 400 sem senha", async () => {
    const res = await request(app).post("/auth/login").send({ email: novoUsuario.email });

    expect(res.status).toBe(400);
  });
});

describe("GET /auth/me (middleware autenticar)", () => {
  it("retorna o usuário do token", async () => {
    const token = await cadastrarELogar();

    const res = await request(app).get("/auth/me").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: "ana@teste.dev", papel: "ALUNO" });
    expect(res.body).not.toHaveProperty("senhaHash");
  });

  it("retorna 401 sem o header Authorization", async () => {
    const res = await request(app).get("/auth/me");

    expect(res.status).toBe(401);
    expect(res.body.erro.codigo).toBe("NAO_AUTENTICADO");
  });

  it("retorna 401 se o header não usar o formato Bearer", async () => {
    const token = await cadastrarELogar();

    const res = await request(app).get("/auth/me").set("Authorization", token);

    expect(res.status).toBe(401);
  });

  it("retorna 401 para token adulterado (ALUNO tentando virar ADMIN)", async () => {
    const token = await cadastrarELogar();
    const [header, payload, assinatura] = token.split(".");
    const dados = JSON.parse(Buffer.from(payload, "base64url").toString());
    const payloadFalso = Buffer.from(JSON.stringify({ ...dados, papel: "ADMIN" })).toString("base64url");

    const res = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${header}.${payloadFalso}.${assinatura}`);

    expect(res.status).toBe(401);
    expect(res.body.erro.mensagem).toBe("Token inválido");
  });

  it("retorna 401 para token assinado com outro segredo", async () => {
    const tokenFalso = jwt.sign({ papel: "ADMIN" }, "segredo-de-um-atacante-qualquer-123", {
      subject: "1",
    });

    const res = await request(app).get("/auth/me").set("Authorization", `Bearer ${tokenFalso}`);

    expect(res.status).toBe(401);
  });

  it('retorna 401 para token sem assinatura (alg "none")', async () => {
    const parte = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const tokenSemAssinatura = `${parte({ alg: "none", typ: "JWT" })}.${parte({ sub: "1", papel: "ADMIN" })}.`;

    const res = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${tokenSemAssinatura}`);

    expect(res.status).toBe(401);
  });

  it("retorna 401 para token expirado", async () => {
    const usuario = await prisma.usuario.create({
      data: { nome: "Ana Teste", email: "ana@teste.dev", senhaHash: "hash-ficticio" },
    });
    const umMinutoAtras = Math.floor(Date.now() / 1000) - 60;
    const tokenExpirado = jwt.sign(
      { papel: "ALUNO", exp: umMinutoAtras },
      process.env.JWT_SECRET!,
      { subject: String(usuario.id) },
    );

    const res = await request(app).get("/auth/me").set("Authorization", `Bearer ${tokenExpirado}`);

    expect(res.status).toBe(401);
    expect(res.body.erro.mensagem).toBe("Token expirado");
  });
});
