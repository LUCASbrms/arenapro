import type { RequestHandler } from "express";
import { TokenExpiredError } from "jsonwebtoken";
import { AppError } from "../errors/AppError";
import { verificarToken } from "../lib/jwt";

// Autenticação: "quem é você?". Exige o header  Authorization: Bearer <token>.
// Token ausente, malformado, adulterado ou expirado -> 401.
// Token válido -> preenche req.usuario = { id, papel } e segue para o próximo handler.
export const autenticar: RequestHandler = (req, _res, next) => {
  const [tipo, token] = req.headers.authorization?.split(" ") ?? [];

  if (tipo !== "Bearer" || !token) {
    throw new AppError(401, "NAO_AUTENTICADO", "Token não informado. Use: Authorization: Bearer <token>");
  }

  try {
    req.usuario = verificarToken(token);
  } catch (erro) {
    const mensagem = erro instanceof TokenExpiredError ? "Token expirado" : "Token inválido";
    throw new AppError(401, "NAO_AUTENTICADO", mensagem);
  }

  next();
};
