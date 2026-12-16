import Anthropic from "@anthropic-ai/sdk";
import type { ClienteIa } from "./ClienteIa";
import { AnthropicClienteIa } from "./AnthropicClienteIa";
import { DesligadaClienteIa } from "./DesligadaClienteIa";
import { SimuladoClienteIa } from "./SimuladoClienteIa";

// Escolhe qual cliente de IA a API usa (instância única, como o gateway de pagamento).

export const MODELO_PADRAO = "claude-opus-5-5";
export const TIMEOUT_IA_EM_MS = 10_000;

type Ambiente = Partial<Record<"NODE_ENV" | "ANTHROPIC_API_KEY" | "ANTHROPIC_MODEL", string>>;

// - Testes (NODE_ENV=test, definido pelo Jest): SEMPRE o simulado, mesmo que exista uma
//   chave no ambiente. Nenhum teste nem o CI chamam a API real.
// - Sem ANTHROPIC_API_KEY: IA desligada (a API sobe e funciona sem a IA).
// - Com chave: SDK oficial, com timeout de 10s e sem retentativas (com as 2 retentativas
//   padrão do SDK, o aluno poderia esperar 30s).
export function criarClienteIa(ambiente: Ambiente = process.env): ClienteIa {
  if (ambiente.NODE_ENV === "test") return new SimuladoClienteIa();

  const chave = ambiente.ANTHROPIC_API_KEY?.trim();
  if (!chave) return new DesligadaClienteIa();

  const sdk = new Anthropic({ apiKey: chave, timeout: TIMEOUT_IA_EM_MS, maxRetries: 0 });
  return new AnthropicClienteIa(sdk, ambiente.ANTHROPIC_MODEL?.trim() || MODELO_PADRAO);
}

export const clienteIa: ClienteIa = criarClienteIa();
