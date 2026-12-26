import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { desativarQuadra, listarTodasAsQuadras, reativarQuadra } from "../api/quadras";
import type { Quadra } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Confirmacao } from "../componentes/Confirmacao";
import { NOMES_MODALIDADE } from "../lib/rotulos";
import { FormularioQuadra } from "../quadras/FormularioQuadra";

// Quadras da arena (ADMIN): lista com as desativadas, criar, editar, desativar e reativar.
// Desativar não apaga (soft delete): a quadra some para os alunos, mas o histórico fica.
export function Quadras() {
  const quadras = useQuery({ queryKey: ["quadras", "todas"], queryFn: listarTodasAsQuadras });
  const [criando, setCriando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Quadras</h1>
        {!criando && (
          <Botao
            onClick={() => {
              setCriando(true);
              setMensagem(null);
            }}
          >
            Nova quadra
          </Botao>
        )}
      </div>

      {mensagem && <Aviso tipo="sucesso">{mensagem}</Aviso>}
      {criando && (
        <FormularioQuadra
          onSalva={(quadra) => {
            setCriando(false);
            setMensagem(`${quadra.nome} criada. Já aparece para os alunos.`);
          }}
          onCancelar={() => setCriando(false)}
        />
      )}

      {quadras.isPending && <p className="text-stone-600">Carregando quadras…</p>}
      {quadras.error && <Aviso tipo="erro">{mensagemDoErro(quadras.error)}</Aviso>}
      {quadras.data?.length === 0 && <Aviso tipo="info">Nenhuma quadra cadastrada ainda.</Aviso>}

      <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
        {quadras.data?.map((quadra) => (
          <CartaoQuadra key={quadra.id} quadra={quadra} avisar={setMensagem} />
        ))}
      </div>
    </div>
  );
}

function CartaoQuadra({ quadra, avisar }: { quadra: Quadra; avisar: (mensagem: string | null) => void }) {
  const queryClient = useQueryClient();
  const [modo, setModo] = useState<"ver" | "editar" | "desativar">("ver");

  const mudarSituacao = useMutation({
    mutationFn: async () => {
      if (quadra.ativa) await desativarQuadra(quadra.id);
      else await reativarQuadra(quadra.id);
    },
    onSuccess: () => {
      avisar(quadra.ativa ? `${quadra.nome} desativada.` : `${quadra.nome} reativada. Já aparece para os alunos.`);
      queryClient.invalidateQueries({ queryKey: ["quadras"] });
      queryClient.invalidateQueries({ queryKey: ["relatorios", "resumo"] }); // muda a ocupação
    },
    onSettled: () => setModo("ver"),
  });

  function abrir(novo: "editar" | "desativar") {
    avisar(null);
    mudarSituacao.reset();
    setModo(novo);
  }

  if (modo === "editar") {
    return (
      <FormularioQuadra
        quadra={quadra}
        onSalva={(salva) => {
          setModo("ver");
          avisar(`${salva.nome} atualizada.`);
        }}
        onCancelar={() => setModo("ver")}
      />
    );
  }

  return (
    <article aria-label={quadra.nome} className={`flex flex-col gap-3 rounded-2xl border border-areia-200 p-4 ${quadra.ativa ? "bg-white" : "bg-stone-100"}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{quadra.nome}</p>
          <p className="text-sm text-stone-600">
            {quadra.modalidades.map((m) => NOMES_MODALIDADE[m]).join(", ")} · {quadra.coberta ? "Coberta" : "Descoberta"}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${quadra.ativa ? "bg-mar-100 text-mar-800" : "bg-stone-200 text-stone-700"}`}>
          {quadra.ativa ? "Ativa" : "Desativada"}
        </span>
      </div>

      {mudarSituacao.error && <Aviso tipo="erro">{mensagemDoErro(mudarSituacao.error)}</Aviso>}

      {modo === "desativar" ? (
        <Confirmacao
          acao="Sim, desativar"
          acaoEmAndamento="Desativando…"
          perigo
          ocupado={mudarSituacao.isPending}
          onConfirmar={() => mudarSituacao.mutate()}
          onVoltar={() => setModo("ver")}
        >
          A quadra deixa de aceitar reservas e turmas novas. O que já está marcado continua valendo. Dá para reativar depois.
        </Confirmacao>
      ) : (
        <div className="flex gap-2">
          <Botao variante="secundario" className="flex-1" onClick={() => abrir("editar")}>
            Editar
          </Botao>
          {quadra.ativa ? (
            <Botao variante="perigo" className="flex-1" onClick={() => abrir("desativar")}>
              Desativar
            </Botao>
          ) : (
            <Botao
              className="flex-1"
              onClick={() => {
                avisar(null);
                mudarSituacao.mutate();
              }}
              disabled={mudarSituacao.isPending}
            >
              {mudarSituacao.isPending ? "Reativando…" : "Reativar"}
            </Botao>
          )}
        </div>
      )}
    </article>
  );
}
