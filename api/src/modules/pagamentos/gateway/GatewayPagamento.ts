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

export type DadosEstorno = {
  transacaoId: string; // a cobrança que será devolvida
  valor: string; // quanto devolver ("50.00" no reembolso parcial); nunca mais que o cobrado
};

export interface GatewayPagamento {
  cobrar(dados: DadosCobranca): Promise<ResultadoCobranca>;
  estornar(dados: DadosEstorno): Promise<void>;
}
