import { z } from "zod";
import { Modalidade } from "../../generated/prisma/client";

// Schemas Zod: descrevem o formato válido dos dados que chegam na requisição.
// O enum vem do Prisma, então o schema do banco e a validação nunca divergem.

const nome = z
  .string({ error: "nome deve ser um texto" })
  .trim()
  .min(2, "nome deve ter pelo menos 2 caracteres")
  .max(60, "nome deve ter no máximo 60 caracteres");

const modalidades = z
  .array(z.enum(Modalidade, { error: "modalidade inválida" }), {
    error: "modalidades deve ser uma lista",
  })
  .min(1, "informe pelo menos uma modalidade")
  .refine((lista) => new Set(lista).size === lista.length, "modalidades não podem se repetir");

const coberta = z.boolean({ error: "coberta deve ser true ou false" });

// POST /quadras. strict(): rejeita campos desconhecidos (ex.: "ativa", "id").
export const criarQuadraSchema = z.strictObject({
  nome,
  modalidades,
  coberta: coberta.optional(),
});

// PATCH /quadras/:id: todos os campos opcionais, mas pelo menos um é obrigatório.
// "ativa" fica de fora de propósito: desativar é papel do DELETE.
export const editarQuadraSchema = z
  .strictObject({
    nome: nome.optional(),
    modalidades: modalidades.optional(),
    coberta: coberta.optional(),
  })
  .refine((dados) => Object.keys(dados).length > 0, "informe pelo menos um campo para editar");

// :id vem da URL como texto; coerce converte para número antes de validar.
export const idParamSchema = z.object({
  id: z.coerce
    .number({ error: "id deve ser um número" })
    .int("id deve ser um número inteiro")
    .positive("id deve ser positivo"),
});

// GET /quadras?incluirInativas=true
export const listarQuadrasQuerySchema = z.object({
  incluirInativas: z
    .enum(["true", "false"], { error: "incluirInativas deve ser true ou false" })
    .optional()
    .transform((valor) => valor === "true"),
});

export type CriarQuadraDTO = z.infer<typeof criarQuadraSchema>;
export type EditarQuadraDTO = z.infer<typeof editarQuadraSchema>;
