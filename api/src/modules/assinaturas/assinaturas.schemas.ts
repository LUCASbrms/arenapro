import { z } from "zod";

// Schemas Zod das assinaturas.

// POST /assinaturas
// strictObject: o aluno escolhe só o plano. Valor, aulas, validade e aluno são decididos
// pela API (catálogo + token); mandar qualquer outro campo -> 400.
export const contratarSchema = z.strictObject({
  planoId: z
    .number({ error: "planoId deve ser um número" })
    .int("planoId deve ser um número inteiro")
    .positive("planoId deve ser positivo"),
});
