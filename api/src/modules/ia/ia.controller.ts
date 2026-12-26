import type { Request, Response } from "express";
import * as iaService from "./ia.service";
import { interpretarReservaSchema } from "./ia.schemas";

// Controller da IA: valida a entrada com Zod e chama o service.
// O id do usuário serve só para o limite de uso (limiteIa.ts); não é enviado à IA.
// 200 (e não 201): nada é criado, a rota só devolve uma proposta.
export async function interpretarReserva(req: Request, res: Response) {
  const { texto } = interpretarReservaSchema.parse(req.body);
  res.json(await iaService.interpretarReserva(texto, req.usuario!.id));
}
