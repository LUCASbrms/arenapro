import type { Request, Response } from "express";
import * as planosService from "./planos.service";

// Controller do catálogo: sem entrada para validar (nenhum filtro).

export async function listar(_req: Request, res: Response) {
  res.json(await planosService.listarAtivos());
}
