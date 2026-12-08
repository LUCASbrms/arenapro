import type { Request, Response } from "express";
import * as pagamentosService from "./pagamentos.service";
import { pagarReservaSchema } from "./pagamentos.schemas";

// Controller dos pagamentos. A rota passa pelo autenticar, então req.usuario existe.

export async function pagar(req: Request, res: Response) {
  const { reservaId } = pagarReservaSchema.parse(req.body);
  // 201: um recurso "pagamento" foi criado.
  res.status(201).json(await pagamentosService.pagar(reservaId, req.usuario!));
}
