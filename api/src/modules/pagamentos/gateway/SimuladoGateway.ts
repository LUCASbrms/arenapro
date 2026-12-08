import { randomUUID } from "node:crypto";
import type { DadosCobranca, DadosEstorno, GatewayPagamento, ResultadoCobranca } from "./GatewayPagamento";

// Gateway de mentira: não fala com nenhum serviço externo nem movimenta dinheiro.
// Sempre aprova e devolve um id de transação no formato "sim_<uuid>".
// Os testes simulam uma recusa com jest.spyOn(gateway, "cobrar").
export class SimuladoGateway implements GatewayPagamento {
  async cobrar(_dados: DadosCobranca): Promise<ResultadoCobranca> {
    return { aprovado: true, transacaoId: `sim_${randomUUID()}` };
  }

  async estornar(_dados: DadosEstorno): Promise<void> {
    // Num gateway real, aqui iria a chamada de estorno (refund), total ou parcial
    // conforme o valor pedido.
  }
}
