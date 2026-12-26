import type { Request, Response } from "express";
import * as relatoriosService from "./relatorios.service";

// Controller dos relatórios: sem entrada para validar por enquanto (nenhum filtro).

export async function noShows(_req: Request, res: Response) {
  res.json(await relatoriosService.clientesComNoShow());
}

export async function inadimplentes(_req: Request, res: Response) {
  res.json(await relatoriosService.clientesInadimplentes());
}

export async function resumoSemanal(req: Request, res: Response) {
  res.json(await relatoriosService.resumoSemanal(req.usuario!.id));
}
