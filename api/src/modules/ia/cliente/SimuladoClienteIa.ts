import type { ClienteIa, ContextoPedidoReserva, NumerosResumoSemanal } from "./ClienteIa";

// IA de mentira, usada nos testes: não fala com nenhum serviço externo.
// Por padrão "não entende" nenhum pedido e devolve um texto fixo no resumo.
// Cada teste define a resposta que quer com jest.spyOn(clienteIa, "...")
// (inclusive respostas inválidas ou erros), como no gateway de pagamento.
export class SimuladoClienteIa implements ClienteIa {
  async interpretarPedidoDeReserva(_contexto: ContextoPedidoReserva): Promise<unknown> {
    return {
      entendeu: false,
      data: null,
      hora: null,
      minuto: null,
      duracaoMinutos: null,
      quadraId: null,
      modalidade: null,
    };
  }

  async escreverResumoSemanal(_numeros: NumerosResumoSemanal): Promise<unknown> {
    return { texto: "Resumo simulado da semana." };
  }
}
