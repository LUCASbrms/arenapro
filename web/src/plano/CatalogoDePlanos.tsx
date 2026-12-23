import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErroApi, mensagemDoErro } from "../api/cliente";
import { contratarPlano, listarPlanos } from "../api/planos";
import type { Assinatura, Plano } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarReais } from "../lib/fuso";
import { AVISO_PAGAMENTO_SIMULADO, descricaoDoPlano, precoDoPlano } from "./textos";

// Catálogo (GET /planos) e contratação (POST /assinaturas) em 2 passos: escolher o plano e
// depois confirmar, já sabendo que o pagamento é simulado. A API contrata e cobra num passo
// só: aprovado -> plano ativo; recusado (402) -> nada fica gravado.
export function CatalogoDePlanos({ aoContratar }: { aoContratar: (mensagem: string) => void }) {
  const queryClient = useQueryClient();
  const planos = useQuery({ queryKey: ["planos"], queryFn: listarPlanos });
  const [escolhido, setEscolhido] = useState<Plano | null>(null);

  const contratar = useMutation({
    mutationFn: (plano: Plano) => contratarPlano(plano.id),
    onSuccess: ({ assinatura, pagamento }) => {
      // Coloca a assinatura nova no cache na hora (a tela troca para "Meu plano" sem esperar
      // outra requisição) e depois confirma com a API.
      queryClient.setQueryData<Assinatura[]>(["assinaturas"], (antigas = []) => [assinatura, ...antigas]);
      queryClient.invalidateQueries({ queryKey: ["assinaturas"] });
      aoContratar(`Plano ${assinatura.plano.nome} contratado! Pagamento simulado de ${formatarReais(pagamento.valor)} aprovado.`);
    },
    onError: (erro) => {
      // Já tem plano ativo (ex.: contratou em outra aba): recarrega para mostrar o plano.
      if (erro instanceof ErroApi && erro.codigo === "PLANO_JA_ATIVO") queryClient.invalidateQueries({ queryKey: ["assinaturas"] });
    },
  });

  if (planos.isPending) return <p className="text-stone-600">Carregando planos…</p>;
  if (planos.error) return <Aviso tipo="erro">{mensagemDoErro(planos.error)}</Aviso>;

  return (
    <section aria-label="Catálogo de planos" className="flex flex-col gap-3">
      <Aviso tipo="info">{AVISO_PAGAMENTO_SIMULADO}</Aviso>

      {planos.data.map((plano) => (
        <article key={plano.id} aria-label={plano.nome} className="flex flex-col gap-3 rounded-2xl border border-areia-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold">{plano.nome}</p>
              <p className="text-sm text-stone-600">{descricaoDoPlano(plano)}</p>
            </div>
            <p className="shrink-0 font-semibold text-mar-700">{precoDoPlano(plano)}</p>
          </div>

          {escolhido?.id === plano.id ? (
            <div className="flex flex-col gap-3 rounded-xl bg-areia-50 p-3">
              <p className="text-sm">
                Contratar <strong>{plano.nome}</strong> por {precoDoPlano(plano)}? O primeiro pagamento é feito agora.{" "}
                <strong>Pagamento simulado</strong>: nada é cobrado de verdade.
              </p>
              {contratar.error && <Aviso tipo="erro">{mensagemDoErro(contratar.error)}</Aviso>}
              <div className="flex gap-2">
                <Botao className="flex-1" onClick={() => contratar.mutate(plano)} disabled={contratar.isPending}>
                  {contratar.isPending ? "Contratando…" : "Confirmar e pagar (simulado)"}
                </Botao>
                <Botao variante="secundario" className="flex-1" onClick={() => setEscolhido(null)} disabled={contratar.isPending}>
                  Voltar
                </Botao>
              </div>
            </div>
          ) : (
            <Botao
              variante="secundario"
              onClick={() => {
                contratar.reset();
                setEscolhido(plano);
              }}
              disabled={contratar.isPending}
            >
              Contratar
            </Botao>
          )}
        </article>
      ))}
    </section>
  );
}
