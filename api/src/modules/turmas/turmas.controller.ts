import type { Request, Response } from "express";
import * as turmasService from "./turmas.service";
import * as aulasService from "./aulas.service";
import { aulaParamsSchema, chamadaSchema, criarTurmaSchema, listarTurmasQuerySchema } from "./turmas.schemas";
import { idParamSchema } from "../quadras/quadras.schemas";

// Controller das turmas e aulas: valida a entrada com Zod, chama o service e escolhe o status.
// Todas as rotas passam pelo autenticar, então req.usuario existe (por isso o "!").
// O aluno e o professor vêm sempre do token, nunca do body.

// Só ADMIN (autorizar na rota).
export async function criar(req: Request, res: Response) {
  const dados = criarTurmaSchema.parse(req.body);
  res.status(201).json(await turmasService.criar(dados));
}

export async function listar(req: Request, res: Response) {
  const filtro = listarTurmasQuerySchema.parse(req.query);
  res.json(await turmasService.listar(filtro));
}

// Só PROFESSOR (autorizar na rota): as turmas dele, pelo id do token.
export async function listarMinhas(req: Request, res: Response) {
  res.json(await turmasService.listarDoProfessor(req.usuario!.id));
}

export async function listarAulas(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  res.json(await turmasService.listarAulas(id, req.usuario!.id));
}

// Só ALUNO (autorizar na rota).
export async function confirmar(req: Request, res: Response) {
  const { id, data } = aulaParamsSchema.parse(req.params);
  res.status(201).json(await aulasService.confirmar(req.usuario!.id, id, data));
}

// Só ALUNO (autorizar na rota). Só mexe na confirmação do próprio aluno do token.
export async function desconfirmar(req: Request, res: Response) {
  const { id, data } = aulaParamsSchema.parse(req.params);
  res.json(await aulasService.desconfirmar(req.usuario!.id, id, data));
}

// PROFESSOR ou ADMIN (autorizar na rota); o service confere se é o professor da turma.
export async function verChamada(req: Request, res: Response) {
  const { id, data } = aulaParamsSchema.parse(req.params);
  res.json(await aulasService.verChamada(req.usuario!, id, data));
}

// Só PROFESSOR (autorizar na rota); o service confere se é o professor da turma.
export async function registrarChamada(req: Request, res: Response) {
  const { id, data } = aulaParamsSchema.parse(req.params);
  const dados = chamadaSchema.parse(req.body);
  res.json(await aulasService.registrarChamada(req.usuario!, id, data, dados));
}
