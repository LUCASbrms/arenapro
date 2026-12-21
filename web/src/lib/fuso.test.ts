import { describe, expect, it } from "vitest";
import { diaDaSemanaIso, diaEmSaoPaulo, formatarDataHora, formatarHora, instanteEmSaoPaulo, somarDias } from "./fuso";

// O front mostra tudo no horário de Brasília, seja qual for o fuso de quem roda o teste.
describe("fuso de Brasília", () => {
  it("converte dia + hora de Brasília para o instante em UTC (-3h)", () => {
    expect(instanteEmSaoPaulo("2026-12-22", 19).toISOString()).toBe("2026-12-22T22:00:00.000Z");
    expect(instanteEmSaoPaulo("2026-12-22", 0).toISOString()).toBe("2026-12-22T03:00:00.000Z");
  });

  it("formata a hora em Brasília, não no fuso da máquina", () => {
    expect(formatarHora("2026-12-22T22:00:00.000Z")).toBe("19:00");
    expect(formatarDataHora("2026-12-22T22:00:00.000Z")).toMatch(/22\/12 às 19:00$/);
  });

  it("perto da meia-noite, o dia é o de Brasília (UTC já virou, Brasília não)", () => {
    expect(diaEmSaoPaulo(new Date("2026-12-22T02:30:00.000Z"))).toBe("2026-12-21");
    expect(diaEmSaoPaulo(new Date("2026-12-22T03:00:00.000Z"))).toBe("2026-12-22");
  });

  it("soma dias atravessando a virada do ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("dia da semana ISO: 1 = segunda, 7 = domingo", () => {
    expect(diaDaSemanaIso("2026-12-21")).toBe(1);
    expect(diaDaSemanaIso("2026-12-27")).toBe(7);
  });
});
