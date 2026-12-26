import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarTurmas } from "../api/turmas";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { NOMES_MODALIDADE, horarioDaTurma } from "../lib/rotulos";
import { FormularioTurma } from "../turmas/FormularioTurma";

// Turmas da arena (ADMIN): lista das ativas, em ordem de dia e hora (GET /turmas), e criação.
export function Turmas() {
  const turmas = useQuery({ queryKey: ["turmas", "todas"], queryFn: () => listarTurmas() });
  const [criando, setCriando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Turmas</h1>
        {!criando && (
          <Botao
            onClick={() => {
              setCriando(true);
              setMensagem(null);
            }}
          >
            Nova turma
          </Botao>
        )}
      </div>

      {mensagem && <Aviso tipo="sucesso">{mensagem}</Aviso>}
      {criando && (
        <FormularioTurma
          onCriada={(turma) => {
            setCriando(false);
            setMensagem(`Turma criada: ${NOMES_MODALIDADE[turma.modalidade]}, ${horarioDaTurma(turma)}, até ${turma.capacidade} alunos por aula.`);
          }}
          onCancelar={() => setCriando(false)}
        />
      )}

      {turmas.isPending && <p className="text-stone-600">Carregando turmas…</p>}
      {turmas.error && <Aviso tipo="erro">{mensagemDoErro(turmas.error)}</Aviso>}
      {turmas.data?.length === 0 && <Aviso tipo="info">Nenhuma turma cadastrada ainda.</Aviso>}

      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {turmas.data?.map((turma) => (
          <li key={turma.id} className="rounded-2xl border border-areia-200 bg-white p-4">
            <p className="font-semibold">{NOMES_MODALIDADE[turma.modalidade]}</p>
            <p className="text-sm text-stone-600">
              Toda {horarioDaTurma(turma)} · {turma.quadra.nome}
            </p>
            <p className="text-sm text-stone-600">
              Prof. {turma.professor.nome} · até {turma.capacidade} alunos
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
