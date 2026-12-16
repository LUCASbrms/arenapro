import { z } from "zod";

// Schemas Zod da IA. Três usos:
// 1) entrada da rota POST /ia/reservas/interpretar;
// 2) formato que a IA é obrigada a seguir (structured outputs: o schema vira JSON Schema
//    e vai no pedido à Anthropic);
// 3) validação de novo, no nosso código, de tudo o que a IA devolver.

const MODALIDADES = ["VOLEI", "FUTEVOLEI", "BEACH_TENNIS", "FUNCIONAL", "BEACH_TENNIS_KIDS"] as const;

// POST /ia/reservas/interpretar
// strictObject: só o texto. Limite de 300 caracteres (custo e superfície de ataque pequenos).
export const interpretarReservaSchema = z.strictObject({
  texto: z
    .string({ error: "texto deve ser um texto" })
    .trim()
    .min(1, "texto não pode ser vazio")
    .max(300, "texto deve ter no máximo 300 caracteres"),
});

// O que a IA extrai do pedido. Ela só preenche campos; quem converte para instante, aplica
// as regras (RN02, RN06) e verifica a disponibilidade é o nosso código.
// Campos que o aluno não mencionou vêm null (nunca inventados).
export const pedidoInterpretadoSchema = z.strictObject({
  entendeu: z.boolean().describe("false se o texto não for um pedido de reserva de quadra"),
  data: z.iso.date().nullable().describe("dia do jogo (AAAA-MM-DD), tirado do calendário fornecido"),
  hora: z.number().int().min(0).max(23).nullable().describe("hora de início no relógio de Brasília (0 a 23)"),
  minuto: z.number().int().min(0).max(59).nullable().describe("minuto de início; null se não foi dito"),
  duracaoMinutos: z.number().int().min(1).max(1440).nullable().describe("só se o aluno disser a duração"),
  quadraId: z.number().int().positive().nullable().describe("id de uma quadra da lista, só se citada"),
  modalidade: z.enum(MODALIDADES).nullable().describe("esporte, só se citado"),
});

// O texto do resumo semanal escrito pela IA.
export const resumoGeradoSchema = z.strictObject({
  texto: z.string().trim().min(1).max(1200),
});

export type InterpretarReservaDTO = z.infer<typeof interpretarReservaSchema>;
export type PedidoInterpretado = z.infer<typeof pedidoInterpretadoSchema>;
