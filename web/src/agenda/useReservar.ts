import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ErroApi, mensagemDoErro } from "../api/cliente";
import { criarReserva } from "../api/reservas";

// Criar reserva (POST /reservas), usado pela Agenda, pela confirmação da IA e pelo formulário
// manual que aparece quando a IA está fora do ar. Um lugar só para a regra do 409.

export const MENSAGEM_HORARIO_TOMADO =
  "Que pena: outra pessoa reservou esse horário agora há pouco. Atualizamos a agenda; escolha outro horário.";

// 409 HORARIO_INDISPONIVEL: alguém reservou o mesmo horário um instante antes
// (a exclusion constraint do banco garante que só um ganha).
export function horarioFoiTomado(erro: unknown) {
  return erro instanceof ErroApi && erro.status === 409 && erro.codigo === "HORARIO_INDISPONIVEL";
}

export function mensagemAoReservar(erro: unknown) {
  return horarioFoiTomado(erro) ? MENSAGEM_HORARIO_TOMADO : mensagemDoErro(erro);
}

export function useReservar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: criarReserva,
    onSuccess: () => {
      // A lista de reservas e a agenda mudaram: o TanStack Query busca de novo.
      queryClient.invalidateQueries({ queryKey: ["minhas-reservas"] });
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
    },
    onError: (erro) => {
      // A agenda na tela está desatualizada: recarrega para o horário aparecer ocupado.
      if (horarioFoiTomado(erro)) queryClient.invalidateQueries({ queryKey: ["agenda"] });
    },
  });
}
