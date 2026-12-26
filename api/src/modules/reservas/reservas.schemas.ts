import { z } from "zod";
import { ehHoraCheia } from "../../lib/fuso";

// Schemas Zod das reservas.

// POST /reservas
// strictObject: o cliente informa quadra e início (e, opcionalmente, a origem).
// fim (RN02: sempre 1h), status (RN05: nasce PENDENTE) e valor são decididos pela API;
// mandar qualquer um deles -> 400.
export const criarReservaSchema = z.strictObject({
  quadraId: z
    .number({ error: "quadraId deve ser um número" })
    .int("quadraId deve ser um número inteiro")
    .positive("quadraId deve ser positivo"),
  // ISO 8601 com fuso obrigatório ("2026-12-10T19:00:00-03:00" ou "...Z").
  // Sem fuso, "19:00" seria ambíguo (19h de onde?), então é rejeitado.
  inicio: z.iso
    .datetime({
      offset: true,
      error: "inicio deve ser data e hora ISO 8601 com fuso (ex.: 2026-12-10T19:00:00-03:00)",
    })
    .transform((texto) => new Date(texto))
    .refine(ehHoraCheia, "inicio deve ser em hora cheia no horário de Brasília (ex.: 19:00)"),
  // Opcional e SÓ INFORMATIVO: "IA" quando o app criou a reserva a partir da proposta do
  // POST /ia/reservas/interpretar. É declarado pelo cliente (a API não tem como conferir),
  // então não altera nenhuma regra: valor, prazo, validações e permissões são os mesmos.
  origem: z.enum(["MANUAL", "IA"], { error: "origem deve ser MANUAL ou IA" }).optional(),
});

// GET /reservas?quadraId=1&dia=2026-12-10  (query string chega como texto)
export const listarPorQuadraEDiaQuerySchema = z.object({
  quadraId: z.coerce
    .number({ error: "quadraId deve ser um número" })
    .int("quadraId deve ser um número inteiro")
    .positive("quadraId deve ser positivo"),
  dia: z.iso.date({ error: "dia deve estar no formato AAAA-MM-DD" }),
});

// GET /reservas/agenda?dia=2026-12-10 (só ADMIN): todas as quadras, então só o dia.
export const agendaDoDiaQuerySchema = z.object({
  dia: z.iso.date({ error: "dia deve estar no formato AAAA-MM-DD" }),
});

export type CriarReservaDTO = z.infer<typeof criarReservaSchema>;
