import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { cancelarPlano, pagarMensalidade } from "../api/planos";
import type { Assinatura } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarData, formatarReais } from "../lib/fuso";
import { textoDeCreditos } from "../lib/rotulos";
import { AVISO_PAGAMENTO_SIMULADO, textoDaValidade, textoDoFinanceiro, type TomFinanceiro } from "./textos";

// "Meu plano": créditos do período atual, validade, situação da mensalidade (só no mensal),
// pagar o mês em aberto (POST /assinaturas/:id/pagar) e cancelar o mensal em 2 passos
// (PATCH /assinaturas/:id/cancelar). Tudo o que aparece aqui foi calculado pela API.

const ESTILO_TOM: Record<TomFinanceiro, string> = {
  ok: "border-mar-200 bg-mar-50 text-mar-800",
  atencao: "border-areia-300 bg-areia-100 text-stone-800",
  atraso: "border-red-200 bg-red-50 text-red-800",
};

type Props = { assinatura: Assinatura; aoConcluir: (mensagem: string) => void };

export function MeuPlano({ assinatura, aoConcluir }: Props) {
  const queryClient = useQueryClient();
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState(false);
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["assinaturas"] });

  const pagar = useMutation({
    mutationFn: () => pagarMensalidade(assinatura.id),
    onSuccess: ({ periodo }) => {
      aoConcluir(`Mensalidade do mês ${periodo.numero} paga (pagamento simulado).`);
      atualizar();
    },
  });

  const cancelar = useMutation({
    mutationFn: () => cancelarPlano(assinatura.id),
    onSuccess: (atualizada) => {
      setConfirmandoCancelamento(false);
      aoConcluir(`Plano cancelado. Ele continua valendo até ${formatarData(atualizada.terminaEm!)}.`);
      atualizar();
    },
    onError: () => setConfirmandoCancelamento(false),
  });

  const periodo = assinatura.periodoAtual!; // plano ATIVA sempre tem período atual
  const financeiro = assinatura.financeiro;
  const situacao = financeiro && textoDoFinanceiro(financeiro);
  const temMesEmAberto = (financeiro?.mesesEmAberto ?? 0) > 0;
  const ocupado = pagar.isPending || cancelar.isPending;
  const erro = pagar.error ?? cancelar.error;
  // Só o mensal que ainda renova pode ser cancelado (pacote e avulso não: 409 na API).
  const podeCancelar = assinatura.plano.tipo === "MENSAL" && assinatura.renovaAutomaticamente;

  return (
    <article aria-label={assinatura.plano.nome} className="flex flex-col gap-4 rounded-2xl border border-areia-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">{assinatura.plano.nome}</p>
          <p className="text-sm text-stone-600">{textoDaValidade(assinatura)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-mar-100 px-2 py-1 text-xs font-medium text-mar-800">Ativo</span>
      </div>

      <section aria-label="Créditos" className="rounded-xl bg-areia-50 p-3">
        <p className="text-sm text-stone-600">Créditos de aula</p>
        <p className="text-2xl font-semibold">
          {periodo.saldo} <span className="text-base font-normal text-stone-600">de {periodo.aulasIncluidas}</span>
        </p>
        <p className="text-sm text-stone-600">
          {assinatura.plano.tipo === "MENSAL"
            ? `Mês atual: ${formatarData(periodo.inicio)} a ${formatarData(periodo.fim)}. Créditos que sobrarem não passam para o mês seguinte.`
            : `Use até ${formatarData(periodo.fim)}. Depois disso os créditos que sobrarem vencem.`}
        </p>
        {periodo.saldo > 0 ? (
          <Link to="/aulas" className="mt-1 inline-block text-sm font-semibold text-mar-700 hover:underline">
            Usar {textoDeCreditos(periodo.saldo)} nas aulas →
          </Link>
        ) : (
          <p className="mt-1 text-sm font-medium">Você usou todos os créditos deste período.</p>
        )}
      </section>

      {situacao && (
        <section aria-label="Mensalidade" className={`flex flex-col gap-3 rounded-xl border p-3 text-sm ${ESTILO_TOM[situacao.tom]}`}>
          <p>{situacao.texto}</p>
          {temMesEmAberto && (
            <>
              <Botao
                onClick={() => {
                  cancelar.reset();
                  pagar.mutate();
                }}
                disabled={ocupado}
              >
                {pagar.isPending ? "Pagando…" : `Pagar mês em aberto (${formatarReais(assinatura.valor)})`}
              </Botao>
              <p className="text-xs">{AVISO_PAGAMENTO_SIMULADO}</p>
            </>
          )}
        </section>
      )}

      {erro && <Aviso tipo="erro">{mensagemDoErro(erro)}</Aviso>}

      {podeCancelar &&
        (confirmandoCancelamento ? (
          <div className="flex flex-col gap-3 rounded-xl bg-areia-50 p-3">
            <p className="text-sm">
              Seu plano continua valendo até <strong>{formatarData(periodo.fim)}</strong> (fim do mês atual) e não renova depois.
              Não há reembolso do mês atual. Cancelar mesmo?
            </p>
            <div className="flex gap-2">
              <Botao variante="perigo" className="flex-1" onClick={() => cancelar.mutate()} disabled={ocupado}>
                {cancelar.isPending ? "Cancelando…" : "Sim, cancelar plano"}
              </Botao>
              <Botao variante="secundario" className="flex-1" onClick={() => setConfirmandoCancelamento(false)} disabled={ocupado}>
                Voltar
              </Botao>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <Botao
              variante="secundario"
              onClick={() => {
                pagar.reset();
                cancelar.reset();
                setConfirmandoCancelamento(true);
              }}
              // Mesma regra da API (409 MENSALIDADE_EM_ABERTO): com mês em aberto não cancela.
              // O botão desabilitado só explica antes; quem decide continua sendo a API.
              disabled={ocupado || temMesEmAberto}
            >
              Cancelar plano
            </Botao>
            {temMesEmAberto && <p className="text-sm text-stone-600">Para cancelar, pague antes a mensalidade em aberto.</p>}
          </div>
        ))}
    </article>
  );
}
