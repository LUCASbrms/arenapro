import { z } from "zod";
import { Modalidade } from "../../generated/prisma/client";

// Schemas Zod das turmas, aulas, confirmações e chamada.

const idPositivo = (campo: string) =>
  z
    .number({ error: `${campo} deve ser um número` })
    .int(`${campo} deve ser um número inteiro`)
    .positive(`${campo} deve ser positivo`);

// POST /turmas (só ADMIN). strictObject: capacidade, ativa e vigenteDesde são decididos
// pela API (capacidade pela modalidade); mandar qualquer um deles -> 400.
export const criarTurmaSchema = z.strictObject({
  modalidade: z.enum(Modalidade, { error: "modalidade inválida" }),
  professorId: idPositivo("professorId"),
  quadraId: idPositivo("quadraId"),
  diaSemana: z
    .number({ error: "diaSemana deve ser um número" })
    .int("diaSemana deve ser um número inteiro")
    .min(1, "diaSemana vai de 1 (segunda) a 7 (domingo)")
    .max(7, "diaSemana vai de 1 (segunda) a 7 (domingo)"),
  // Hora cheia no horário de Brasília: 19 = 19:00. A aula dura 1h.
  hora: z
    .number({ error: "hora deve ser um número" })
    .int("hora deve ser um número inteiro (hora cheia)")
    .min(0, "hora vai de 0 a 23")
    .max(23, "hora vai de 0 a 23"),
});

// GET /turmas?modalidade=BEACH_TENNIS
export const listarTurmasQuerySchema = z.object({
  modalidade: z.enum(Modalidade, { error: "modalidade inválida" }).optional(),
});

// /turmas/:id/aulas/:data -> data é o dia da aula em Brasília (AAAA-MM-DD).
export const aulaParamsSchema = z.object({
  id: z.coerce
    .number({ error: "id deve ser um número" })
    .int("id deve ser um número inteiro")
    .positive("id deve ser positivo"),
  data: z.iso.date({ error: "data deve estar no formato AAAA-MM-DD" }),
});

// PATCH /turmas/:id/aulas/:data/chamada (só o professor da turma).
// Pode mandar só parte dos alunos e repetir depois (corrigir).
export const chamadaSchema = z.strictObject({
  presencas: z
    .array(
      z.strictObject({
        alunoId: idPositivo("alunoId"),
        situacao: z.enum(["PRESENTE", "FALTOU"], { error: "situacao deve ser PRESENTE ou FALTOU" }),
      }),
      { error: "presencas deve ser uma lista" },
    )
    .min(1, "informe pelo menos um aluno")
    .refine(
      (lista) => new Set(lista.map((p) => p.alunoId)).size === lista.length,
      "o mesmo aluno não pode aparecer duas vezes",
    ),
});

export type CriarTurmaDTO = z.infer<typeof criarTurmaSchema>;
export type ChamadaDTO = z.infer<typeof chamadaSchema>;
