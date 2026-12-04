import { z } from "zod";

// E-mail normalizado (sem espaços e em minúsculas) antes de validar e de salvar,
// assim "Ana@Exemplo.com" e "ana@exemplo.com" são a mesma conta.
const email = z
  .string({ error: "email deve ser um texto" })
  .trim()
  .toLowerCase()
  .pipe(z.email("email inválido"));

// POST /auth/cadastro. strictObject rejeita campos extras: mandar "papel" dá 400,
// então ninguém consegue se cadastrar como ADMIN. O papel é sempre ALUNO (no service).
export const cadastroSchema = z.strictObject({
  nome: z
    .string({ error: "nome deve ser um texto" })
    .trim()
    .min(2, "nome deve ter pelo menos 2 caracteres")
    .max(100, "nome deve ter no máximo 100 caracteres"),
  email,
  senha: z
    .string({ error: "senha deve ser um texto" })
    .min(8, "senha deve ter pelo menos 8 caracteres")
    // O bcrypt ignora o que passar de 72 bytes; acentos ocupam 2 bytes cada.
    .refine((s) => Buffer.byteLength(s, "utf8") <= 72, "senha muito longa (máximo de 72 caracteres)"),
});

// POST /auth/login. Aqui não validamos regras de senha: só precisa vir preenchida.
export const loginSchema = z.strictObject({
  email,
  senha: z.string({ error: "senha deve ser um texto" }).min(1, "informe a senha"),
});

export type CadastroDTO = z.infer<typeof cadastroSchema>;
export type LoginDTO = z.infer<typeof loginSchema>;
