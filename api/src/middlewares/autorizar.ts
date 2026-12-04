import type { RequestHandler } from "express";
import type { Papel } from "../generated/prisma/client";
import { AppError } from "../errors/AppError";

// Autorização: "você pode fazer isso?". Deve vir DEPOIS do autenticar.
// É uma "fábrica de middleware": recebe os papéis permitidos e devolve o middleware.
// Uso: autorizar("ADMIN")  ou  autorizar("ADMIN", "PROFESSOR")
export function autorizar(...papeisPermitidos: Papel[]): RequestHandler {
  return (req, _res, next) => {
    // Proteção caso alguém esqueça de colocar o autenticar antes
    if (!req.usuario) {
      throw new AppError(401, "NAO_AUTENTICADO", "Usuário não autenticado");
    }

    // Logado, mas sem o papel necessário -> 403 (diferente de 401)
    if (!papeisPermitidos.includes(req.usuario.papel)) {
      throw new AppError(403, "SEM_PERMISSAO", "Você não tem permissão para esta ação");
    }

    next();
  };
}
