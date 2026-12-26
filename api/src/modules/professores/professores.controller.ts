import type { Request, Response } from "express";
import * as professoresService from "./professores.service";

// Controller dos professores: sem entrada para validar (nenhum filtro).
export async function listar(_req: Request, res: Response) {
  res.json(await professoresService.listar());
}
