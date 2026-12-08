import type { GatewayPagamento } from "./GatewayPagamento";
import { SimuladoGateway } from "./SimuladoGateway";

// Instância única do gateway usada pela API (pagar e estornar).
// Por enquanto só existe o simulado (enum GatewayPagamento = SIMULADO no banco).
export const GATEWAY_ATUAL = "SIMULADO" as const;
export const gateway: GatewayPagamento = new SimuladoGateway();
