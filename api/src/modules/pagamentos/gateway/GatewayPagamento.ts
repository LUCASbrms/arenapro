// Contrato que qualquer gateway de pagamento precisa cumprir.
// O service só conhece esta interface: trocar o SimuladoGateway por um gateway
// real (Stripe, Mercado Pago...) não muda a regra de negócio, só esta peça.

export type DadosCobranca = {
  valor: string; // em reais, com 2 casas ("100.00"); dinheiro não trafega como float
  referencia: string; // identifica a cobrança do nosso lado (ex.: "reserva-42")
};

export type ResultadoCobranca =
  | { aprovado: true; transacaoId: string }
  | { aprovado: false; transacaoId: string | null; motivo: string };

export interface GatewayPagamento {
  cobrar(dados: DadosCobranca): Promise<ResultadoCobranca>;
  estornar(transacaoId: string): Promise<void>;
}
