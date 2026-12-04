import jwt, { type SignOptions } from "jsonwebtoken";
import { z } from "zod";
import { Papel } from "../generated/prisma/client";

// Centraliza tudo sobre o token JWT: o segredo, como gerar e como verificar.

// Falha na inicialização se o segredo estiver ausente ou curto demais:
// melhor a API não subir do que assinar tokens com um segredo fraco.
const SEGREDO = process.env.JWT_SECRET;
if (!SEGREDO || SEGREDO.length < 32) {
  throw new Error("JWT_SECRET ausente ou curto demais (mínimo 32 caracteres). Veja o .env.example.");
}
const EXPIRA_EM = (process.env.JWT_EXPIRES_IN || "1d") as SignOptions["expiresIn"];

// Algoritmo fixo na geração E na verificação. Sem isso, um token forjado com
// outro algoritmo (ex.: "none", sem assinatura) poderia ser aceito.
const ALGORITMO = "HS256";

export type UsuarioToken = { id: number; papel: Papel };

// O payload leva só o necessário: id (no campo padrão "sub") e papel.
// Nunca coloque dados sensíveis: o payload é apenas codificado, qualquer um consegue ler.
export function gerarToken(usuario: UsuarioToken): string {
  return jwt.sign({ papel: usuario.papel }, SEGREDO!, {
    subject: String(usuario.id),
    expiresIn: EXPIRA_EM,
    algorithm: ALGORITMO,
  });
}

// Confere se o payload tem o formato que esperamos, mesmo com assinatura válida.
const payloadSchema = z.object({
  sub: z.coerce.number().int().positive(),
  papel: z.enum(Papel),
});

// Lança erro do jsonwebtoken (TokenExpiredError, JsonWebTokenError) ou do Zod
// se o token for inválido. Quem chama (middleware autenticar) decide a resposta.
export function verificarToken(token: string): UsuarioToken {
  const payload = jwt.verify(token, SEGREDO!, { algorithms: [ALGORITMO] });
  const { sub, papel } = payloadSchema.parse(payload);
  return { id: sub, papel };
}
