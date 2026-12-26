import request from "supertest";
import app from "../src/app";
import { headerDoPapel, usuarioDoPapel } from "./helpers/auth";

// GET /professores: lista para o formulário de turma, só ADMIN.

describe("GET /professores", () => {
  it("401 sem token e 403 para ALUNO e PROFESSOR", async () => {
    expect((await request(app).get("/professores")).status).toBe(401);
    expect((await request(app).get("/professores").set(await headerDoPapel("ALUNO"))).status).toBe(403);
    expect((await request(app).get("/professores").set(await headerDoPapel("PROFESSOR"))).status).toBe(403);
  });

  it("devolve só os professores, e deles só id e nome", async () => {
    const admin = await headerDoPapel("ADMIN");
    await usuarioDoPapel("ALUNO");
    const p1 = (await usuarioDoPapel("PROFESSOR")).usuario;
    const p2 = (await usuarioDoPapel("PROFESSOR")).usuario;

    const res = await request(app).get("/professores").set(admin);

    expect(res.status).toBe(200);
    // toEqual é exato: um campo a mais (email, senhaHash) faria o teste falhar.
    expect(res.body).toHaveLength(2);
    expect(res.body).toEqual(
      expect.arrayContaining([
        { id: p1.id, nome: p1.nome },
        { id: p2.id, nome: p2.nome },
      ]),
    );
  });
});
