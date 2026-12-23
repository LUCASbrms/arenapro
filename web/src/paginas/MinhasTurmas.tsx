import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarMinhasTurmas } from "../api/turmas";
import { aulasDaChamada } from "../chamada/aulasDaChamada";
import { Aviso } from "../componentes/Aviso";
import { formatarDataHora, formatarHora } from "../lib/fuso";
import { NOMES_MODALIDADE, horarioDaTurma } from "../lib/rotulos";

// Tela inicial do professor: as turmas dele (GET /turmas/minhas, o professor vem do token)
// e, em cada uma, as 2 últimas aulas que já começaram e as 2 próximas. Tocar numa aula
// abre a chamada dela.
export function MinhasTurmas() {
  const turmas = useQuery({ queryKey: ["minhas-turmas"], queryFn: listarMinhasTurmas });
  const agora = new Date();

  if (turmas.isPending) return <p className="text-stone-600">Carregando suas turmas…</p>;
  if (turmas.error) return <Aviso tipo="erro">{mensagemDoErro(turmas.error)}</Aviso>;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Minhas turmas</h1>
        <p className="text-sm text-stone-600">Escolha a aula para ver quem confirmou e fazer a chamada.</p>
      </div>

      {turmas.data.length === 0 && <Aviso tipo="info">Você ainda não tem turmas. Fale com a administração da arena.</Aviso>}

      {turmas.data.map((turma) => {
        const titulo = `${NOMES_MODALIDADE[turma.modalidade]}, ${horarioDaTurma(turma)}`;
        return (
          <article key={turma.id} aria-label={titulo} className="flex flex-col gap-3 rounded-2xl border border-areia-200 bg-white p-4">
            <div>
              <p className="font-semibold">{NOMES_MODALIDADE[turma.modalidade]}</p>
              <p className="text-sm text-stone-600">
                Toda {horarioDaTurma(turma)} · {turma.quadra.nome} · até {turma.capacidade} alunos
              </p>
            </div>
            <ul className="flex flex-col gap-2">
              {aulasDaChamada(turma, agora).map((aula) => (
                <li key={aula.data}>
                  <Link
                    to={`/minhas-turmas/${turma.id}/${aula.data}`}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-areia-200 bg-areia-50 px-3 py-2 text-sm hover:border-mar-600"
                  >
                    <span className="font-medium">{formatarDataHora(aula.inicio)}</span>
                    <span className={aula.comecou ? "font-semibold text-mar-700" : "text-stone-600"}>
                      {aula.comecou ? "Fazer chamada" : `Abre às ${formatarHora(aula.inicio)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </div>
  );
}
