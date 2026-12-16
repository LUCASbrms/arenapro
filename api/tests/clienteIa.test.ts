import { APIConnectionError, APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import { AnthropicClienteIa, MAX_TOKENS_IA, type SdkAnthropic } from "../src/modules/ia/cliente/AnthropicClienteIa";
import { criarClienteIa, MODELO_PADRAO } from "../src/modules/ia/cliente";
import { DesligadaClienteIa } from "../src/modules/ia/cliente/DesligadaClienteIa";
import { SimuladoClienteIa } from "../src/modules/ia/cliente/SimuladoClienteIa";
import { ErroIa, type ContextoPedidoReserva } from "../src/modules/ia/cliente/ClienteIa";

// Implementação real (AnthropicClienteIa) com um SDK FALSO: nenhuma chamada de rede.
// Confere o pedido montado (modelo, effort, structured outputs, sem ferramentas) e o
// tratamento de cada stop_reason e erro.

const CONTEXTO: ContextoPedidoReserva = {
  texto: "amanhã 19h",
  agora: { data: "2026-12-15", hora: "14:30", diaDaSemana: "terça-feira" },
  calendario: [{ data: "2026-12-15", diaDaSemana: "terça-feira" }],
  quadras: [{ id: 1, nome: "Quadra 1", modalidades: ["VOLEI"] }],
};

const PEDIDO_OK = {
  entendeu: true,
  data: "2026-12-16",
  hora: 19,
  minuto: null,
  duracaoMinutos: null,
  quadraId: 1,
  modalidade: null,
};

// Resposta da API no formato da Message do SDK (só os campos que o código lê).
function resposta(stopReason: string, texto: string) {
  return {
    stop_reason: stopReason,
    content: [
      { type: "thinking", thinking: "", signature: "x" }, // ignorado
      { type: "text", text: texto },
    ],
  };
}

function sdkFalso(comportamento: () => Promise<unknown>) {
  const create = jest.fn((..._parametros: unknown[]) => comportamento());
  return { sdk: { messages: { create } } as unknown as SdkAnthropic, create };
}

async function motivoDaFalha(promessa: Promise<unknown>) {
  try {
    await promessa;
  } catch (erro) {
    return erro instanceof ErroIa ? erro.motivo : "OUTRO";
  }
  return "SEM_ERRO";
}

describe("AnthropicClienteIa", () => {
  it("monta o pedido com o modelo, effort baixo, structured outputs e sem ferramentas", async () => {
    const { sdk, create } = sdkFalso(async () => resposta("end_turn", JSON.stringify(PEDIDO_OK)));
    const cliente = new AnthropicClienteIa(sdk, "modelo-de-teste");

    await expect(cliente.interpretarPedidoDeReserva(CONTEXTO)).resolves.toEqual(PEDIDO_OK);

    const parametros = create.mock.calls[0][0] as Record<string, any>;
    expect(parametros.model).toBe("modelo-de-teste");
    expect(parametros.max_tokens).toBe(MAX_TOKENS_IA);
    expect(parametros.output_config.effort).toBe("low");
    expect(parametros.output_config.format.type).toBe("json_schema");
    expect(parametros.output_config.format.schema.required).toEqual(
      expect.arrayContaining(["entendeu", "data", "hora", "quadraId"]),
    );
    expect(parametros.tools).toBeUndefined();
    expect(parametros.fallbacks).toBeUndefined(); // decisão: sem fallback de modelo
    // o texto do aluno vai como dado, dentro da tag
    expect(parametros.messages[0].content).toContain("<pedido_do_aluno>\namanhã 19h\n</pedido_do_aluno>");
  });

  it("devolve o JSON do resumo", async () => {
    const { sdk } = sdkFalso(async () => resposta("end_turn", '{"texto":"Semana boa."}'));
    const cliente = new AnthropicClienteIa(sdk, MODELO_PADRAO);
    const numeros = {} as Parameters<AnthropicClienteIa["escreverResumoSemanal"]>[0];
    await expect(cliente.escreverResumoSemanal(numeros)).resolves.toEqual({ texto: "Semana boa." });
  });

  it.each([
    ["refusal", resposta("refusal", ""), "RECUSA"],
    ["max_tokens", resposta("max_tokens", '{"entendeu": tr'), "MAX_TOKENS"],
    ["outro stop_reason", resposta("tool_use", "{}"), "RESPOSTA_INVALIDA"],
    ["texto que não é JSON", resposta("end_turn", "Claro! Amanhã às 19h."), "RESPOSTA_INVALIDA"],
  ])("falha com %s", async (_caso, respostaDaApi, motivo) => {
    const { sdk } = sdkFalso(async () => respostaDaApi);
    const cliente = new AnthropicClienteIa(sdk, MODELO_PADRAO);
    expect(await motivoDaFalha(cliente.interpretarPedidoDeReserva(CONTEXTO))).toBe(motivo);
  });

  it("transforma timeout em TIMEOUT e erro de conexão em API", async () => {
    const comTimeout = new AnthropicClienteIa(
      sdkFalso(async () => {
        throw new APIConnectionTimeoutError();
      }).sdk,
      MODELO_PADRAO,
    );
    const foraDoAr = new AnthropicClienteIa(
      sdkFalso(async () => {
        throw new APIConnectionError({ message: "fora do ar" });
      }).sdk,
      MODELO_PADRAO,
    );
    expect(await motivoDaFalha(comTimeout.interpretarPedidoDeReserva(CONTEXTO))).toBe("TIMEOUT");
    expect(await motivoDaFalha(foraDoAr.escreverResumoSemanal({} as never))).toBe("API");
  });
});

describe("criarClienteIa", () => {
  it("nos testes usa sempre o simulado, mesmo com chave", () => {
    expect(criarClienteIa({ NODE_ENV: "test", ANTHROPIC_API_KEY: "sk-ficticia" })).toBeInstanceOf(SimuladoClienteIa);
  });

  it.each([undefined, "", "   "])("sem chave (%p), a IA fica desligada", (chave) => {
    expect(criarClienteIa({ NODE_ENV: "development", ANTHROPIC_API_KEY: chave })).toBeInstanceOf(DesligadaClienteIa);
  });

  it("com chave, usa a implementação real (sem chamar a API ao criar)", () => {
    expect(criarClienteIa({ NODE_ENV: "production", ANTHROPIC_API_KEY: "sk-ficticia" })).toBeInstanceOf(
      AnthropicClienteIa,
    );
  });

  it("a IA desligada falha com o motivo DESLIGADA", async () => {
    expect(await motivoDaFalha(new DesligadaClienteIa().interpretarPedidoDeReserva())).toBe("DESLIGADA");
  });
});
