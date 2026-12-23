import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarMinhasAssinaturas } from "../api/planos";
import { listarAulasDaTurma, listarTurmas } from "../api/turmas";
import type { Modalidade, Turma } from "../api/tipos";
import { CartaoAula } from "../aulas/CartaoAula";
import { Aviso } from "../componentes/Aviso";
import { formatarData } from "../lib/fuso";
import { NOMES_MODALIDADE, horarioDaTurma, textoDeCreditos } from "../lib/rotulos";

// Aulas do aluno: turmas por modalidade (GET /turmas?modalidade=), e as próximas aulas de
// cada turma com as vagas (GET /turmas/:id/aulas), carregadas só quando o aluno abre a turma.
// No topo, os créditos do plano (GET /assinaturas/minhas), que confirmar e desconfirmar mudam.

const MODALIDADES = Object.keys(NOMES_MODALIDADE) as Modalidade[];

export function Aulas() {
  const [modalidade, setModalidade] = useState<Modalidade | null>(null);
  const turmas = useQuery({
    queryKey: ["turmas", modalidade ?? "todas"],
    queryFn: () => listarTurmas(modalidade ?? undefined),
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Aulas</h1>
        <p className="text-sm text-stone-600">Confirme presença até 2h antes da aula. Cada aula usa 1 crédito do seu plano.</p>
      </div>

      <ResumoDosCreditos />

      <div role="group" aria-label="Modalidade" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Filtro ativo={modalidade === null} onClick={() => setModalidade(null)}>
          Todas
        </Filtro>
        {MODALIDADES.map((m) => (
          <Filtro key={m} ativo={modalidade === m} onClick={() => setModalidade(m)}>
            {NOMES_MODALIDADE[m]}
          </Filtro>
        ))}
      </div>

      {turmas.isPending && <p className="text-stone-600">Carregando turmas…</p>}
      {turmas.error && <Aviso tipo="erro">{mensagemDoErro(turmas.error)}</Aviso>}
      {turmas.data?.length === 0 && <Aviso tipo="info">Nenhuma turma nesta modalidade por enquanto.</Aviso>}

      {turmas.data?.map((turma) => (
        <CartaoTurma key={turma.id} turma={turma} />
      ))}
    </div>
  );
}

// "Você tem 3 créditos até 21/01" ou, sem plano, o atalho para contratar.
function ResumoDosCreditos() {
  const assinaturas = useQuery({ queryKey: ["assinaturas"], queryFn: listarMinhasAssinaturas });
  if (!assinaturas.data) return null; // carregando ou erro: as aulas aparecem do mesmo jeito

  const periodo = assinaturas.data.find((a) => a.status === "ATIVA")?.periodoAtual;
  if (!periodo) {
    return (
      <Aviso tipo="info">
        Você não tem um plano ativo, então ainda não dá para confirmar presença.{" "}
        <Link to="/plano" className="font-semibold underline">
          Ver planos
        </Link>
      </Aviso>
    );
  }
  return (
    <p className="rounded-xl bg-mar-50 px-4 py-3 text-sm text-mar-800">
      Você tem <strong>{textoDeCreditos(periodo.saldo)}</strong> para usar até {formatarData(periodo.fim)}.
    </p>
  );
}

function CartaoTurma({ turma }: { turma: Turma }) {
  const [aberta, setAberta] = useState(false);
  const titulo = `${NOMES_MODALIDADE[turma.modalidade]}, ${horarioDaTurma(turma)}`;

  return (
    <article aria-label={titulo} className="flex flex-col gap-3 rounded-2xl border border-areia-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{NOMES_MODALIDADE[turma.modalidade]}</p>
          <p className="text-sm text-stone-600">
            Toda {horarioDaTurma(turma)} · {turma.quadra.nome} · Prof. {turma.professor.nome}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={aberta}
          onClick={() => setAberta(!aberta)}
          className="min-h-11 shrink-0 text-sm font-semibold text-mar-700 hover:underline"
        >
          {aberta ? "Fechar" : "Ver aulas"}
        </button>
      </div>
      {aberta && <ProximasAulas turmaId={turma.id} />}
    </article>
  );
}

function ProximasAulas({ turmaId }: { turmaId: number }) {
  const aulas = useQuery({ queryKey: ["aulas", turmaId], queryFn: () => listarAulasDaTurma(turmaId) });

  if (aulas.isPending) return <p className="text-sm text-stone-600">Carregando aulas…</p>;
  if (aulas.error) return <Aviso tipo="erro">{mensagemDoErro(aulas.error)}</Aviso>;
  if (aulas.data.length === 0) return <p className="text-sm text-stone-600">Sem aulas nas próximas semanas.</p>;

  return (
    <ul className="flex flex-col gap-2">
      {aulas.data.map((aula) => (
        <li key={aula.data}>
          <CartaoAula turmaId={turmaId} aula={aula} />
        </li>
      ))}
    </ul>
  );
}

function Filtro({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium ${
        ativo ? "border-mar-600 bg-mar-600 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-mar-600"
      }`}
    >
      {children}
    </button>
  );
}
