import type { Request, Response } from "express";
import * as authService from "./auth.service";
import { cadastroSchema, loginSchema } from "./auth.schemas";

// Mesmo papel do controller de quadras: valida com Zod, chama o service, responde.

export async function cadastrar(req: Request, res: Response) {
  const dados = cadastroSchema.parse(req.body);
  res.status(201).json(await authService.cadastrar(dados));
}

export async function login(req: Request, res: Response) {
  const dados = loginSchema.parse(req.body);
  res.json(await authService.login(dados));
}

// Só é chamada depois do middleware autenticar, então req.usuario existe (por isso o "!").
export async function me(req: Request, res: Response) {
  res.json(await authService.buscarPorId(req.usuario!.id));
}
