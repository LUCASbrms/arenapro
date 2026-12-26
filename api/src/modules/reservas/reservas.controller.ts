import type { Request, Response } from "express";
import * as reservasService from "./reservas.service";
import { agendaDoDiaQuerySchema, criarReservaSchema, listarPorQuadraEDiaQuerySchema } from "./reservas.schemas";
import { idParamSchema } from "../quadras/quadras.schemas";

// Controller das reservas: valida a entrada com Zod, chama o service e escolhe o status.
// Todas as rotas passam pelo autenticar antes, então req.usuario existe (por isso o "!").
// O cliente da reserva vem sempre do token, nunca do body.

export async function criar(req: Request, res: Response) {
  const dados = criarReservaSchema.parse(req.body);
  res.status(201).json(await reservasService.criar(req.usuario!.id, dados));
}

export async function listarMinhas(req: Request, res: Response) {
  res.json(await reservasService.listarDoCliente(req.usuario!.id));
}

export async function listarPorQuadraEDia(req: Request, res: Response) {
  const { quadraId, dia } = listarPorQuadraEDiaQuerySchema.parse(req.query);
  res.json(await reservasService.listarPorQuadraEDia(quadraId, dia));
}

// Só ADMIN (garantido pelo autorizar na rota): traz o nome do cliente.
export async function agendaDoDia(req: Request, res: Response) {
  const { dia } = agendaDoDiaQuerySchema.parse(req.query);
  res.json(await reservasService.agendaDoDia(dia));
}

export async function cancelar(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.json(await reservasService.cancelar(id, req.usuario!));
}

// Só ADMIN (garantido pelo autorizar na rota).
export async function marcarNoShow(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.json(await reservasService.marcarNoShow(id));
}
