import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HORARIO_FUNCIONAMENTO } from "../agenda/montarGrade";
import { mensagemDoErro } from "../api/cliente";
import { listarProfessores } from "../api/professores";
import { listarQuadras } from "../api/quadras";
import { criarTurma } from "../api/turmas";
import type { Modalidade, Turma } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Confirmacao } from "../componentes/Confirmacao";
import { Selecao } from "../componentes/Selecao";
import { DIAS_DA_SEMANA, NOMES_MODALIDADE, horarioDaTurma } from "../lib/rotulos";

// Criar turma (POST /turmas) em 2 passos: preencher e confirmar. Ainda não existe editar nem
// encerrar turma, então o segundo passo mostra o que vai ser criado antes de gravar.
// Capacidade e início da vigência são decididos pela API.

const HORAS = Array.from({ length: HORARIO_FUNCIONAMENTO.fecha - HORARIO_FUNCIONAMENTO.abre }, (_, i) => HORARIO_FUNCIONAMENTO.abre + i);

const VAZIO = { quadraId: "", modalidade: "", professorId: "", diaSemana: "", hora: "" };

type Props = { onCriada: (turma: Turma) => void; onCancelar: () => void };

export function FormularioTurma({ onCriada, onCancelar }: Props) {
  const queryClient = useQueryClient();
  const quadras = useQuery({ queryKey: ["quadras"], queryFn: listarQuadras }); // só as ativas
  const professores = useQuery({ queryKey: ["professores"], queryFn: listarProfessores });

  const [campos, setCampos] = useState(VAZIO); // <select> trabalha com texto; vira número ao enviar
  const [confirmando, setConfirmando] = useState(false);

  const quadra = quadras.data?.find((q) => q.id === Number(campos.quadraId));
  const professor = professores.data?.find((p) => p.id === Number(campos.professorId));
  const completo = Object.values(campos).every((valor) => valor !== "");

  const criar = useMutation({
    mutationFn: () =>
      criarTurma({
        quadraId: Number(campos.quadraId),
        modalidade: campos.modalidade as Modalidade,
        professorId: Number(campos.professorId),
        diaSemana: Number(campos.diaSemana),
        hora: Number(campos.hora),
      }),
    onSuccess: (turma) => {
      queryClient.invalidateQueries({ queryKey: ["turmas"] });
      onCriada(turma);
    },
    // Ex.: 409, já existe turma ou reserva nesse horário. O que foi escolhido fica na tela.
    onError: () => setConfirmando(false),
  });

  // Mudar qualquer campo volta para o passo 1 e tira o erro antigo da tela.
  function mudar(novos: Partial<typeof VAZIO>) {
    setCampos((atuais) => ({ ...atuais, ...novos }));
    setConfirmando(false);
    criar.reset();
  }

  function mudarQuadra(quadraId: string) {
    // A turma só pode ter uma modalidade que a quadra atende: se a escolhida não serve mais, limpa.
    const nova = quadras.data?.find((q) => q.id === Number(quadraId));
    const serve = nova?.modalidades.some((m) => m === campos.modalidade);
    mudar({ quadraId, modalidade: serve ? campos.modalidade : "" });
  }

  function revisar(evento: FormEvent) {
    evento.preventDefault();
    if (completo) setConfirmando(true);
  }

  const erroAoCarregar = quadras.error ?? professores.error;

  return (
    <form onSubmit={revisar} aria-label="Nova turma" className="flex flex-col gap-4 rounded-2xl border border-mar-200 bg-white p-4">
      <h2 className="font-semibold">Nova turma</h2>
      {erroAoCarregar && <Aviso tipo="erro">{mensagemDoErro(erroAoCarregar)}</Aviso>}
      {professores.data?.length === 0 && <Aviso tipo="info">Nenhum professor cadastrado: sem professor não dá para criar turma.</Aviso>}
      {criar.error && <Aviso tipo="erro">{mensagemDoErro(criar.error)}</Aviso>}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Selecao
          rotulo="Quadra"
          required
          value={campos.quadraId}
          onChange={(e) => mudarQuadra(e.target.value)}
          opcoes={(quadras.data ?? []).map((q) => ({ valor: q.id, texto: q.nome }))}
        />
        <Selecao
          rotulo={quadra ? "Modalidade" : "Modalidade (escolha a quadra antes)"}
          required
          disabled={!quadra}
          value={campos.modalidade}
          onChange={(e) => mudar({ modalidade: e.target.value })}
          opcoes={(quadra?.modalidades ?? []).map((m) => ({ valor: m, texto: NOMES_MODALIDADE[m] }))}
        />
        <Selecao
          rotulo="Professor"
          required
          value={campos.professorId}
          onChange={(e) => mudar({ professorId: e.target.value })}
          opcoes={(professores.data ?? []).map((p) => ({ valor: p.id, texto: p.nome }))}
        />
        <Selecao
          rotulo="Dia da semana"
          required
          value={campos.diaSemana}
          onChange={(e) => mudar({ diaSemana: e.target.value })}
          opcoes={DIAS_DA_SEMANA.map((texto, valor) => ({ valor, texto })).slice(1)}
        />
        <Selecao
          rotulo="Horário"
          required
          value={campos.hora}
          onChange={(e) => mudar({ hora: e.target.value })}
          opcoes={HORAS.map((h) => ({ valor: h, texto: `${String(h).padStart(2, "0")}:00` }))}
        />
      </div>

      {confirmando && quadra && professor ? (
        <Confirmacao
          acao="Criar turma"
          acaoEmAndamento="Criando…"
          ocupado={criar.isPending}
          onConfirmar={() => criar.mutate()}
          onVoltar={() => setConfirmando(false)}
        >
          <strong>
            {NOMES_MODALIDADE[campos.modalidade as Modalidade]}, {horarioDaTurma({ diaSemana: Number(campos.diaSemana), hora: Number(campos.hora) })}
          </strong>{" "}
          · {quadra.nome} · Prof. {professor.nome}. A quadra fica bloqueada para reservas nesse horário toda semana. Ainda não dá para
          editar nem encerrar uma turma pelo sistema.
        </Confirmacao>
      ) : (
        <div className="flex gap-2">
          <Botao type="submit" className="flex-1" disabled={!completo}>
            Revisar
          </Botao>
          <Botao variante="secundario" className="flex-1" onClick={onCancelar}>
            Cancelar
          </Botao>
        </div>
      )}
    </form>
  );
}
