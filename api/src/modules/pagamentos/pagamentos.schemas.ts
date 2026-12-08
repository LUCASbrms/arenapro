import { z } from "zod";

// POST /pagamentos
// O cliente só diz QUAL reserva quer pagar. O valor vem da reserva (gravado na
// criação), nunca do body: strictObject rejeita "valor", "status" etc. com 400.
export const pagarReservaSchema = z.strictObject({
  reservaId: z
    .number({ error: "reservaId deve ser um número" })
    .int("reservaId deve ser um número inteiro")
    .positive("reservaId deve ser positivo"),
});
