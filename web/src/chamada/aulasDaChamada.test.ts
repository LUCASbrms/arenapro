import { describe, expect, it } from "vitest";
import type { HorarioDaTurma } from "../api/tipos";
import { aulasDaChamada, inicioDaAula } from "./aulasDaChamada";

// Turma de segunda às 18h (Brasília = 21:00 UTC), vigente desde 01/11/2026.
const turma: HorarioDaTurma = { diaSemana: 1, hora: 18, vigenteDesde: "2026-11-01T12:00:00.000Z", quadra: { id: 1 } };

const datas = (agora: string, t: HorarioDaTurma = turma) =>
  aulasDaChamada(t, new Date(agora)).map((a) => `${a.data}${a.comecou ? " (começou)" : ""}`);

describe("inicioDaAula", () => {
  it("só nos dias da turma e a partir do vigenteDesde", () => {
    expect(inicioDaAula(turma, "2026-12-21")?.toISOString()).toBe("2026-12-21T21:00:00.000Z");
    expect(inicioDaAula(turma, "2026-12-22")).toBeNull(); // terça
    expect(inicioDaAula(turma, "2026-10-26")).toBeNull(); // segunda, mas antes do vigenteDesde
  });
});

describe("aulasDaChamada: 2 que já começaram + 2 próximas, em ordem", () => {
  it("segunda ao meio-dia: a aula de hoje ainda é próxima", () => {
    expect(datas("2026-12-21T15:00:00.000Z")).toEqual(["2026-12-07 (começou)", "2026-12-14 (começou)", "2026-12-21", "2026-12-28"]);
  });

  it("exatamente no início da aula: a chamada já abre (igual à API)", () => {
    expect(datas("2026-12-21T21:00:00.000Z")).toEqual([
      "2026-12-14 (começou)",
      "2026-12-21 (começou)",
      "2026-12-28",
      "2027-01-04",
    ]);
  });

  it("um milissegundo antes do início: ainda não começou", () => {
    expect(datas("2026-12-21T20:59:59.999Z")[2]).toBe("2026-12-21");
  });

  it("turma nova: não inventa aula antes do vigenteDesde", () => {
    const nova = { ...turma, vigenteDesde: "2026-12-10T12:00:00.000Z" };
    expect(datas("2026-12-21T15:00:00.000Z", nova)).toEqual(["2026-12-14 (começou)", "2026-12-21", "2026-12-28"]);
  });

  it("aula das 22h: o dia é o de Brasília, mesmo já sendo o dia seguinte em UTC", () => {
    const das22h = { ...turma, hora: 22 };
    // 23:00 de segunda em Brasília = 02:00 de terça em UTC.
    const aulas = aulasDaChamada(das22h, new Date("2026-12-22T02:00:00.000Z"));
    expect(aulas[1]).toMatchObject({ data: "2026-12-21", comecou: true });
    expect(aulas[1].inicio.toISOString()).toBe("2026-12-22T01:00:00.000Z");
  });
});
