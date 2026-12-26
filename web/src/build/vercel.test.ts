import { describe, expect, it } from "vitest";
import configuracao from "../../vercel.json";
import { verificarAmbienteDeBuild } from "./verificarAmbiente";

// O que muda no deploy na Vercel: a regra das rotas e a conferência da VITE_API_URL.

describe("vercel.json", () => {
  it.each(["/agenda", "/minhas-turmas/1/2026-12-21", "/rota-que-nao-existe"])(
    "recarregar %s entrega o index.html (o React Router resolve a rota)",
    (caminho) => {
      const regra = configuracao.rewrites.find((r) => new RegExp(`^${r.source}$`).test(caminho));
      expect(regra?.destination).toBe("/index.html");
    },
  );
});

describe("verificarAmbienteDeBuild", () => {
  it.each([
    ["ausente", undefined],
    ["vazia", ""],
    ["localhost", "http://localhost:3333"],
    ["sem https", "http://api.teste"],
  ])("na Vercel, VITE_API_URL %s: o build falha", (_caso, url) => {
    expect(() => verificarAmbienteDeBuild({ VERCEL: "1", VITE_API_URL: url })).toThrow("VITE_API_URL");
  });

  it("na Vercel, com a URL https: passa", () => {
    expect(() => verificarAmbienteDeBuild({ VERCEL: "1", VITE_API_URL: "https://api.teste" })).not.toThrow();
  });

  it("fora da Vercel (computador, CI): não exige nada", () => {
    expect(() => verificarAmbienteDeBuild({})).not.toThrow();
  });
});
