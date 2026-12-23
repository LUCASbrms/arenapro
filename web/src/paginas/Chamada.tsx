import { useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarMinhasTurmas, registrarChamada, verChamada } from "../api/turmas";
import type { AlunoNaChamada, Chamada as DadosChamada, SituacaoNaChamada } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarData, formatarDataHora, formatarHora } from "../lib/fuso";
import { NOMES_MODALIDADE } from "../lib/rotulos";

// Chamada de uma aula (/minhas-turmas/:turmaId/:data).
// - Sempre: a lista de quem confirmou (GET /turmas/:id/aulas/:data/chamada).
// - Antes do início: só leitura, com o aviso de quando a chamada abre. Não deixamos clicar
//   para tomar o 409 AULA_NAO_COMECOU (a API continua recusando se alguém tentar).
// - Depois do início: PRESENTE ou FALTOU por aluno e "Salvar chamada" (PATCH, tudo ou nada).
//   Dá para corrigir e salvar de novo. O crédito do aluno nunca volta, nem se faltou.

export function Chamada() {
  const { turmaId: turmaIdTexto = "", data = "" } = useParams();
  const turmaId = Number(turmaIdTexto);

  const chamada = useQuery({ queryKey: ["chamada", turmaId, data], queryFn: () => verChamada(turmaId, data) });
  // Só para o título (modalidade e quadra). Já está no cache se veio de "Minhas turmas".
  const turmas = useQuery({ queryKey: ["minhas-turmas"], queryFn: listarMinhasTurmas });
  const turma = turmas.data?.find((t) => t.id === turmaId);

  return (
    <div className="flex flex-col gap-4">
      <Link to="/minhas-turmas" className="text-sm font-semibold text-mar-700 hover:underline">
        ← Minhas turmas
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">Chamada</h1>
        <p className="text-sm text-stone-600">
          {turma && `${NOMES_MODALIDADE[turma.modalidade]} · ${turma.quadra.nome} · `}
          {chamada.data ? formatarDataHora(chamada.data.inicio) : data}
        </p>
      </div>

      {chamada.isPending && <p className="text-stone-600">Carregando a chamada…</p>}
      {chamada.error && <Aviso tipo="erro">{mensagemDoErro(chamada.error)}</Aviso>}
      {/* key: trocar de aula recomeça as marcações do zero. */}
      {chamada.data && <ListaDaChamada key={`${turmaId}-${data}`} chamada={chamada.data} />}
    </div>
  );
}

function ListaDaChamada({ chamada }: { chamada: DadosChamada }) {
  const queryClient = useQueryClient();
  const agora = new Date();
  // Mesma regra da API (chamadaLiberada): a partir do início da aula, inclusive.
  const aberta = new Date(chamada.inicio).getTime() <= agora.getTime();

  // Marcações na tela, começando pelo que já está gravado (CONFIRMADA = ainda sem marcação).
  const [marcacoes, setMarcacoes] = useState<Record<number, SituacaoNaChamada>>(() => marcacoesGravadas(chamada.alunos));
  const [salva, setSalva] = useState(false);

  const salvar = useMutation({
    mutationFn: () =>
      registrarChamada(
        chamada.turmaId,
        chamada.data,
        Object.entries(marcacoes).map(([alunoId, situacao]) => ({ alunoId: Number(alunoId), situacao })),
      ),
    onSuccess: (atualizada) => {
      queryClient.setQueryData(["chamada", chamada.turmaId, chamada.data], atualizada);
      setSalva(true);
    },
  });

  if (chamada.alunos.length === 0) {
    return <Aviso tipo="info">Ninguém confirmou presença nesta aula.</Aviso>;
  }

  const semMarcacao = chamada.alunos.filter((a) => !marcacoes[a.aluno.id]).length;

  function marcar(alunoId: number, situacao: SituacaoNaChamada) {
    setSalva(false);
    salvar.reset();
    setMarcacoes((atuais) => ({ ...atuais, [alunoId]: situacao }));
  }

  return (
    <section aria-label="Alunos confirmados" className="flex flex-col gap-3">
      {aberta ? (
        <p className="text-sm text-stone-600">
          {chamada.alunos.length} confirmado(s). Marque quem veio e quem faltou; dá para corrigir depois.
        </p>
      ) : (
        <Aviso tipo="info">
          A chamada abre às {formatarHora(chamada.inicio)} de {formatarData(chamada.inicio)}, no horário da aula. Até lá, você vê
          quem confirmou presença.
        </Aviso>
      )}

      <ul className="flex flex-col gap-2">
        {chamada.alunos.map(({ aluno }) => (
          <li key={aluno.id} className="flex flex-col gap-2 rounded-xl border border-areia-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-medium">{aluno.nome}</span>
            {aberta ? (
              <div role="group" aria-label={`Presença de ${aluno.nome}`} className="flex gap-2">
                <BotaoSituacao ativo={marcacoes[aluno.id] === "PRESENTE"} onClick={() => marcar(aluno.id, "PRESENTE")}>
                  Presente
                </BotaoSituacao>
                <BotaoSituacao ativo={marcacoes[aluno.id] === "FALTOU"} perigo onClick={() => marcar(aluno.id, "FALTOU")}>
                  Faltou
                </BotaoSituacao>
              </div>
            ) : (
              <span className="text-sm text-stone-600">Confirmou</span>
            )}
          </li>
        ))}
      </ul>

      {aberta && (
        <>
          {salva && <Aviso tipo="sucesso">Chamada salva.</Aviso>}
          {salvar.error && <Aviso tipo="erro">{mensagemDoErro(salvar.error)}</Aviso>}
          {semMarcacao > 0 && <p className="text-sm text-stone-600">Falta marcar {semMarcacao} aluno(s).</p>}
          <Botao onClick={() => salvar.mutate()} disabled={salvar.isPending || Object.keys(marcacoes).length === 0}>
            {salvar.isPending ? "Salvando…" : "Salvar chamada"}
          </Botao>
        </>
      )}
    </section>
  );
}

function marcacoesGravadas(alunos: AlunoNaChamada[]) {
  const marcacoes: Record<number, SituacaoNaChamada> = {};
  for (const a of alunos) if (a.status !== "CONFIRMADA") marcacoes[a.aluno.id] = a.status;
  return marcacoes;
}

function BotaoSituacao({ ativo, perigo = false, onClick, children }: { ativo: boolean; perigo?: boolean; onClick: () => void; children: string }) {
  const cor = ativo ? (perigo ? "border-red-600 bg-red-600 text-white" : "border-mar-600 bg-mar-600 text-white") : "border-stone-300 bg-white text-stone-700";
  return (
    <button type="button" aria-pressed={ativo} onClick={onClick} className={`min-h-11 flex-1 rounded-xl border px-4 text-sm font-semibold sm:flex-none ${cor}`}>
      {children}
    </button>
  );
}
