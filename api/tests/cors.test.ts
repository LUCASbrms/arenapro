import request from "supertest";
import app from "../src/app";
import { origemPermitida } from "../src/lib/cors";

// CORS: só a origem de CORS_ORIGIN recebe o header Access-Control-Allow-Origin.
// Origem fictícia do front em desenvolvimento.
const ORIGEM_DO_FRONT = "http://localhost:5173";
const valorOriginal = process.env.CORS_ORIGIN;

beforeEach(() => {
  process.env.CORS_ORIGIN = ORIGEM_DO_FRONT;
});

afterAll(() => {
  if (valorOriginal === undefined) delete process.env.CORS_ORIGIN;
  else process.env.CORS_ORIGIN = valorOriginal;
});

describe("origemPermitida (regra pura)", () => {
  it.each([
    ["igual à configurada", ORIGEM_DO_FRONT, ORIGEM_DO_FRONT, true],
    ["outra origem", "http://site-malicioso.test", ORIGEM_DO_FRONT, false],
    ["outra porta", "http://localhost:5174", ORIGEM_DO_FRONT, false],
    ["sem origem (curl, Supertest)", undefined, ORIGEM_DO_FRONT, false],
    ["sem CORS_ORIGIN", ORIGEM_DO_FRONT, undefined, false],
    ["CORS_ORIGIN vazio", ORIGEM_DO_FRONT, "", false],
    ["CORS_ORIGIN = * é ignorado", ORIGEM_DO_FRONT, "*", false],
    ["espaços na configuração", ORIGEM_DO_FRONT, ` ${ORIGEM_DO_FRONT} `, true],
  ])("%s", (_caso, origem, configurada, esperado) => {
    expect(origemPermitida(origem, configurada)).toBe(esperado);
  });
});

describe("CORS no app", () => {
  it("libera a origem configurada", async () => {
    const res = await request(app).get("/health").set("Origin", ORIGEM_DO_FRONT);

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGEM_DO_FRONT);
  });

  it("não libera outra origem (nunca responde *)", async () => {
    const res = await request(app).get("/health").set("Origin", "http://site-malicioso.test");

    // A API responde, mas sem o header o navegador bloqueia a leitura da resposta.
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sem CORS_ORIGIN, nenhuma origem é liberada", async () => {
    delete process.env.CORS_ORIGIN;

    const res = await request(app).get("/health").set("Origin", ORIGEM_DO_FRONT);

    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("responde o preflight com os métodos e o header Authorization", async () => {
    const res = await request(app)
      .options("/reservas")
      .set("Origin", ORIGEM_DO_FRONT)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");

    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGEM_DO_FRONT);
    expect(res.headers["access-control-allow-methods"]).toContain("PATCH");
    expect(res.headers["access-control-allow-headers"]).toContain("Authorization");
  });
});
