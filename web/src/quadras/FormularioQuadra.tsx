import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { criarQuadra, editarQuadra } from "../api/quadras";
import type { Modalidade, Quadra } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Campo, MensagemDoCampo } from "../componentes/Campo";
import { NOMES_MODALIDADE } from "../lib/rotulos";
import { erroDoNome, separarErros, temErro, type ErrosPorCampo } from "../lib/validacao";

// Formulário único para criar (sem "quadra") e editar (com "quadra").

const MODALIDADES = Object.keys(NOMES_MODALIDADE) as Modalidade[];

type Props = { quadra?: Quadra; onSalva: (quadra: Quadra) => void; onCancelar: () => void };

export function FormularioQuadra({ quadra, onSalva, onCancelar }: Props) {
  const queryClient = useQueryClient();
  const [nome, setNome] = useState(quadra?.nome ?? "");
  const [modalidades, setModalidades] = useState<Modalidade[]>(quadra?.modalidades ?? []);
  const [coberta, setCoberta] = useState(quadra?.coberta ?? true);
  const [errosLocais, setErrosLocais] = useState<ErrosPorCampo>({});

  const salvar = useMutation({
    mutationFn: () => {
      const dados = { nome: nome.trim(), modalidades, coberta };
      return quadra ? editarQuadra(quadra.id, dados) : criarQuadra(dados);
    },
    onSuccess: (salva) => {
      // ["quadras"] é o começo da chave de todas as listas de quadras: atualiza todas.
      queryClient.invalidateQueries({ queryKey: ["quadras"] });
      // A quantidade de quadras ativas entra na conta da ocupação.
      queryClient.invalidateQueries({ queryKey: ["relatorios", "resumo"] });
      onSalva(salva);
    },
  });

  const { porCampo, geral } = separarErros(salvar.error, ["nome", "modalidades"]);
  const erros = temErro(errosLocais) ? errosLocais : porCampo;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const novos: ErrosPorCampo = {
      nome: erroDoNome(nome),
      modalidades: modalidades.length === 0 ? "Escolha pelo menos uma modalidade." : undefined,
    };
    setErrosLocais(novos);
    if (temErro(novos)) salvar.reset();
    else salvar.mutate();
  }

  function alternar(modalidade: Modalidade) {
    setModalidades((atuais) => (atuais.includes(modalidade) ? atuais.filter((m) => m !== modalidade) : [...atuais, modalidade]));
  }

  return (
    <form
      onSubmit={enviar}
      noValidate
      aria-label={quadra ? `Editar ${quadra.nome}` : "Nova quadra"}
      className="flex flex-col gap-4 rounded-2xl border border-mar-200 bg-white p-4"
    >
      <h2 className="font-semibold">{quadra ? `Editar ${quadra.nome}` : "Nova quadra"}</h2>
      {geral && <Aviso tipo="erro">{geral}</Aviso>}

      <Campo rotulo="Nome" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-stone-700">Modalidades</legend>
        <div className="flex flex-wrap gap-x-5">
          {MODALIDADES.map((m) => (
            <Marcador key={m} rotulo={NOMES_MODALIDADE[m]} marcado={modalidades.includes(m)} onChange={() => alternar(m)} />
          ))}
        </div>
        {erros.modalidades && <MensagemDoCampo>{erros.modalidades}</MensagemDoCampo>}
      </fieldset>

      <Marcador rotulo="Quadra coberta" marcado={coberta} onChange={() => setCoberta(!coberta)} />

      <div className="flex gap-2">
        <Botao type="submit" className="flex-1" disabled={salvar.isPending}>
          {salvar.isPending ? "Salvando…" : quadra ? "Salvar" : "Criar quadra"}
        </Botao>
        <Botao variante="secundario" className="flex-1" onClick={onCancelar} disabled={salvar.isPending}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

function Marcador({ rotulo, marcado, onChange }: { rotulo: string; marcado: boolean; onChange: () => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" checked={marcado} onChange={onChange} className="size-5 accent-mar-600" />
      {rotulo}
    </label>
  );
}
