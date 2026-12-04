import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client";
import { AppError } from "../errors/AppError";

// Formato único de erro da API:
// { "erro": { "codigo": "...", "mensagem": "...", "detalhes"?: [...] } }

// Rota que não existe -> 404 no mesmo formato padrão.
export const rotaNaoEncontrada: RequestHandler = (req, res) => {
  res.status(404).json({
    erro: { codigo: "ROTA_NAO_ENCONTRADA", mensagem: `Rota ${req.method} ${req.path} não existe` },
  });
};

// Middleware de erros: o Express reconhece pela assinatura com 4 parâmetros.
// No Express 5, erros lançados em handlers async chegam aqui automaticamente.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // 400: dados inválidos (body, params ou query) detectados pelo Zod
  if (err instanceof ZodError) {
    res.status(400).json({
      erro: {
        codigo: "VALIDACAO",
        mensagem: "Dados inválidos",
        detalhes: err.issues.map((issue) => ({
          campo: issue.path.join("."),
          mensagem: issue.message,
        })),
      },
    });
    return;
  }

  // 400: JSON malformado no body (erro lançado pelo express.json())
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      erro: { codigo: "JSON_INVALIDO", mensagem: "O corpo da requisição não é um JSON válido" },
    });
    return;
  }

  // Erros esperados lançados pelo service (404, 409...)
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ erro: { codigo: err.codigo, mensagem: err.message } });
    return;
  }

  // 409: violação de @unique no banco. Rede de segurança para requisições
  // simultâneas que passaram pela checagem do service ao mesmo tempo.
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    res.status(409).json({
      erro: { codigo: "CONFLITO", mensagem: "Já existe um registro com esses dados" },
    });
    return;
  }

  // 500: erro inesperado. Loga no servidor, mas não expõe detalhes ao cliente.
  console.error(err);
  res.status(500).json({ erro: { codigo: "ERRO_INTERNO", mensagem: "Erro interno do servidor" } });
};
