import { describe, expect, it } from "vitest";
import type { ReservaDaAgenda, Turma } from "../api/tipos";
import { montarGrade } from "./montarGrade";

// Segunda, 21/12/2026. Agora = 12:00 em Brasília (15:00 UTC).
const DIA = "2026-12-21";
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const turmaSegunda18h: Turma = {
  id: 1,
  modalidade: "VOLEI",
  diaSemana: 1,
  hora: 18,
  vigenteDesde: "2026-11-01T12:00:00.000Z",
  quadra: { id: 1, nome: "Quadra 1" },
};

function reserva(inicio: string, fim: string): ReservaDaAgenda {
  return { id: 1, quadraId: 1, inicio, fim, status: "CONFIRMADA" };
}

function estados(grade: ReturnType<typeof montarGrade>) {
  return Object.fromEntries(grade.map((h) => [h.hora, h.estado]));
}

describe("montarGrade", () => {
  it("mostra das 7h às 22h (último jogo começa às 22h, fecha às 23h)", () => {
    const grade = montarGrade({ quadraId: 1, dia: DIA, reservas: [], turmas: [], agora: AGORA });

    expect(grade.map((h) => h.hora)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
    expect(grade[0].inicio.toISOString()).toBe("2026-12-21T10:00:00.000Z");
  });

  it("horário que já começou (inclusive o de agora) é 'passou'; o seguinte é livre", () => {
    const e = estados(montarGrade({ quadraId: 1, dia: DIA, reservas: [], turmas: [], agora: AGORA }));

    expect(e[11]).toBe("passou");
    expect(e[12]).toBe("passou");
    expect(e[13]).toBe("livre");
  });

  it("reserva ocupa as horas que cruza (inclusive uma reserva de 2h)", () => {
    const reservas = [reserva("2026-12-21T22:00:00.000Z", "2026-12-22T00:00:00.000Z")]; // 19h às 21h
    const e = estados(montarGrade({ quadraId: 1, dia: DIA, reservas, turmas: [], agora: AGORA }));

    expect(e[18]).toBe("livre");
    expect(e[19]).toBe("ocupado");
    expect(e[20]).toBe("ocupado");
    expect(e[21]).toBe("livre");
  });

  it("aula da turma ocupa a quadra no dia da semana e hora dela (RN09)", () => {
    const e = estados(montarGrade({ quadraId: 1, dia: DIA, reservas: [], turmas: [turmaSegunda18h], agora: AGORA }));

    expect(e[18]).toBe("aula");
    expect(e[17]).toBe("livre");
  });

  it("aula não ocupa outra quadra nem outro dia da semana", () => {
    const outraQuadra = estados(montarGrade({ quadraId: 2, dia: DIA, reservas: [], turmas: [turmaSegunda18h], agora: AGORA }));
    const terca = estados(montarGrade({ quadraId: 1, dia: "2026-12-22", reservas: [], turmas: [turmaSegunda18h], agora: AGORA }));

    expect(outraQuadra[18]).toBe("livre");
    expect(terca[18]).toBe("livre");
  });

  it("aula antes do vigenteDesde da turma não ocupa", () => {
    const turmaNova = { ...turmaSegunda18h, vigenteDesde: "2026-12-25T12:00:00.000Z" };
    const e = estados(montarGrade({ quadraId: 1, dia: DIA, reservas: [], turmas: [turmaNova], agora: AGORA }));

    expect(e[18]).toBe("livre");
  });
});
