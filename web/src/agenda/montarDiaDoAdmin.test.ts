import { describe, expect, it } from "vitest";
import type { ReservaDoAdmin } from "../api/tipos";
import { quadrasFicticias, turmasFicticias } from "../testes/servidor";
import { montarDiaDoAdmin } from "./montarDiaDoAdmin";

// Segunda, 21/12/2026: a turma fictícia tem aula às 18h na Quadra 1.
const SEGUNDA = "2026-12-21";

function jogo(id: number, quadraId: number, inicio: string, fim: string): ReservaDoAdmin {
  return {
    id,
    inicio,
    fim,
    status: "CONFIRMADA",
    quadra: { id: quadraId, nome: `Quadra ${quadraId}` },
    cliente: { id: 1, nome: "Cliente Fictício" },
    podeMarcarNoShow: false,
  };
}
const AS_19H = jogo(1, 1, "2026-12-21T22:00:00.000Z", "2026-12-21T23:00:00.000Z");
const AS_17H = jogo(2, 1, "2026-12-21T20:00:00.000Z", "2026-12-21T21:00:00.000Z");

describe("montarDiaDoAdmin", () => {
  it("junta jogos e aulas de cada quadra em ordem de horário", () => {
    const [q1, q2] = montarDiaDoAdmin({ dia: SEGUNDA, quadras: quadrasFicticias, turmas: turmasFicticias, reservas: [AS_19H, AS_17H] });

    expect(q1.itens.map((i) => [i.tipo, i.inicio.toISOString()])).toEqual([
      ["jogo", "2026-12-21T20:00:00.000Z"],
      ["aula", "2026-12-21T21:00:00.000Z"],
      ["jogo", "2026-12-21T22:00:00.000Z"],
    ]);
    expect(q2.itens).toEqual([]); // quadra ativa aparece mesmo vazia
  });

  it("a aula só entra no dia da semana da turma e a partir do vigenteDesde", () => {
    const itens = (dia: string) => montarDiaDoAdmin({ dia, quadras: quadrasFicticias, turmas: turmasFicticias, reservas: [] })[0].itens;

    expect(itens(SEGUNDA)).toHaveLength(1);
    expect(itens("2026-12-22")).toHaveLength(0); // terça
    expect(itens("2026-10-26")).toHaveLength(0); // segunda antes de a turma existir
  });

  it("quadra desativada só aparece se tiver algo marcado", () => {
    const quadras = quadrasFicticias.map((q) => ({ ...q, ativa: false }));
    const dia = montarDiaDoAdmin({ dia: SEGUNDA, quadras, turmas: [], reservas: [AS_19H] });

    expect(dia.map((q) => q.quadra.id)).toEqual([1]);
  });
});
