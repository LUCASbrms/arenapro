import type { Request, Response } from "express";
import * as assinaturasService from "./assinaturas.service";
import { contratarSchema } from "./assinaturas.schemas";
import { idParamSchema } from "../quadras/quadras.schemas";

// Controller das assinaturas: valida a entrada com Zod, chama o service e escolhe o status.
// Todas as rotas passam pelo autenticar, então req.usuario existe (por isso o "!").
// O aluno vem sempre do token, nunca do body.

export async function contratar(req: Request, res: Response) {
  const { planoId } = contratarSchema.parse(req.body);
  // 201: foram criados a assinatura, o 1º período e o pagamento.
  res.status(201).json(await assinaturasService.contratar(req.usuario!.id, planoId));
}

export async function listarMinhas(req: Request, res: Response) {
  res.json(await assinaturasService.listarDoAluno(req.usuario!.id));
}

export async function pagar(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.status(201).json(await assinaturasService.pagar(id, req.usuario!));
}

export async function cancelar(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.json(await assinaturasService.cancelar(id, req.usuario!));
}
