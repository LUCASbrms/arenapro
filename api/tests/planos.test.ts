import request from "supertest";
import app from "../src/app";

// Catálogo de planos (dados da migration *_planos, que os testes não apagam).

describe("GET /planos", () => {
  it("é pública e devolve o catálogo com os valores fictícios", async () => {
    const res = await request(app).get("/planos");

    expect(res.status).toBe(200);
    expect(res.body.map(({ id: _id, ...resto }: { id: number }) => resto)).toEqual([
      { codigo: "AVULSO", nome: "Aula avulsa", tipo: "PACOTE", aulas: 1, validadeDias: 30, valor: "40.00" },
      { codigo: "MENSAL_1X", nome: "Mensal 1x por semana", tipo: "MENSAL", aulas: 4, validadeDias: null, valor: "120.00" },
      { codigo: "MENSAL_2X", nome: "Mensal 2x por semana", tipo: "MENSAL", aulas: 8, validadeDias: null, valor: "200.00" },
      { codigo: "PACOTE_10", nome: "Pacote de 10 aulas", tipo: "PACOTE", aulas: 10, validadeDias: 60, valor: "350.00" },
    ]);
  });
});
