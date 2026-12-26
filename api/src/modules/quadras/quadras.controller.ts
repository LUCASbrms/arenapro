import type { Request, Response } from "express";
import * as quadrasService from "./quadras.service";
import {
  criarQuadraSchema,
  editarQuadraSchema,
  idParamSchema,
  listarQuadrasQuerySchema,
} from "./quadras.schemas";

// Controller: a "ponte" HTTP. Valida a entrada com Zod (parse lança ZodError -> 400
// no errorHandler), chama o service e escolhe o status da resposta.
// Sem try/catch: no Express 5, erros de funções async vão direto ao errorHandler.

export async function listar(req: Request, res: Response) {
  const { incluirInativas } = listarQuadrasQuerySchema.parse(req.query);
  res.json(await quadrasService.listar(incluirInativas));
}

export async function buscarPorId(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.json(await quadrasService.buscarPorId(id));
}

export async function criar(req: Request, res: Response) {
  const dados = criarQuadraSchema.parse(req.body);
  res.status(201).json(await quadrasService.criar(dados));
}

export async function editar(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  const dados = editarQuadraSchema.parse(req.body);
  res.json(await quadrasService.editar(id, dados));
}

export async function desativar(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  await quadrasService.desativar(id);
  res.status(204).send(); // 204 No Content: deu certo, sem corpo na resposta
}

export async function reativar(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.json(await quadrasService.reativar(id));
}
