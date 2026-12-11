# Levantamento de requisitos – ArenaPro

## Como este levantamento foi feito
Não houve entrevista com uma arena real. As respostas abaixo são **premissas**
que defini a partir do que conheço de arenas de areia.

## 1. Perguntas e premissas

### Agendamento
- Como as reservas são feitas hoje?
  - **Premissa:** As reservas são feitas pelo WhatsApp e depois registradas manualmente em um caderno.
- Qual a duração de uma reserva (1h, 1h30)? Existe horário mínimo?
  - **Premissa:** A duração padrão de uma reserva é de 1 hora.
- Quais os horários de funcionamento? Abre em feriados?
  - **Premissa:** A arena funciona praticamente o dia todo, inclusive em feriados.
- O que acontece quando o cliente cancela? E quando não aparece (no-show)?
  - **Premissa:** Não há informação precisa. Acredita-se que, nos jogos de beach tennis, os participantes confirmam a presença até um horário limite, o que permite avisar com antecedência quando alguém não vai comparecer.
  - **Premissa (definida no desenvolvimento):** o cancelamento segue o reembolso por faixa de antecedência, e o no-show é marcado pelo ADMIN depois do jogo, sem reembolso (ver "Premissas registradas durante o desenvolvimento").

### Cobrança
- Como o cliente paga: hora avulsa, mensalidade ou pacote de aulas?
  - **Premissa:** As aulas são cobradas por plano (aula avulsa, mensalidade ou pacote de aulas), e os jogos são cobrados por horário reservado. Os planos não se aplicam à reserva de quadra.
- O preço muda por horário (ex.: noite mais cara)?
  - **Premissa:** Acredita-se que o preço não varia conforme o horário.
- Como o dono sabe quem está devendo?
  - **Premissa:** O dono confere no caderno quem ainda não pagou a mensalidade e cobra cada aluno individualmente pelo WhatsApp. Esse controle manual é demorado e sujeito a esquecimentos.

### Turmas, professores e presença
- Quais modalidades têm aula? Quantos alunos por turma?
  - **Premissa:** Há aulas de beach tennis, vôlei, futevôlei, treinamento funcional e beach tennis kids.
- Como é feita a chamada hoje?
  - **Premissa:** A chamada é feita por mensagem no WhatsApp.
- Como funciona o pacote de aulas (quantas aulas, validade)?
  - **Premissa:** Acredita-se que o plano mais comum seja o de 1 aula por semana, com mensalidade de valor fictício R$ 120,00. Além dele, há a aula avulsa, o mensal de 2 aulas por semana e o pacote de 10 aulas (ver "Planos de aula" em "Premissas registradas durante o desenvolvimento").

### Clima
- O que acontece com as aulas e reservas quando chove?
  - **Premissa:** As quadras são cobertas, então a chuva não afeta as aulas nem as reservas.
- Como os alunos são avisados?
  - **Premissa:** Como as quadras são cobertas, o clima não é um problema e as aulas não são canceladas. Por isso, não existe um processo de aviso por clima.

### Dores
- O que mais dá dor de cabeça no dia a dia da arena?
  - **Premissa:** A principal dificuldade é a ausência de um sistema que agilize a gestão de reservas, aulas e cobranças.

## 2. Requisitos funcionais (RF)
- RF01 – O sistema deve permitir que o cliente reserve uma quadra informando data e horário.
- RF02 – O sistema deve permitir que o cliente cancele uma reserva.
- RF03 – O sistema deve permitir que o professor registre a presença dos alunos de uma turma.
- RF04 – O sistema deve permitir cadastrar turmas por modalidade (beach tennis, vôlei, futevôlei, funcional e beach tennis kids).
- RF05 – O sistema deve exibir a lista de clientes com pagamentos em atraso.
- RF06 – O sistema deve permitir que o aluno contrate e pague um plano de aulas e acompanhe o saldo de créditos e a validade.

## 3. Requisitos não funcionais (RNF)
- RNF01 – As senhas devem ser armazenadas criptografadas (bcrypt).
- RNF02 – O sistema deve funcionar bem no navegador do celular (layout responsivo).
- RNF03 – A API deve ser desenvolvida em Node.js com TypeScript e rodar em Docker.

## 4. Regras de negócio (RN)
- RN01 – Uma quadra não pode ter duas reservas no mesmo horário.
- RN02 – Cada reserva tem duração padrão de 1 hora.
- RN03 – A arena funciona todos os dias, inclusive em feriados.
- RN04 – O cliente deve confirmar a presença até um horário limite antes do jogo.
- RN05 – A reserva só é confirmada após o pagamento.
- RN06 – A reserva sempre começa em hora cheia (ex.: 19:00, nunca 19:30), no horário de Brasília (America/Sao_Paulo). Evita buracos de 30 minutos na grade de horários.
- RN07 – Cada aluno pode ter no máximo 1 plano de aulas ativo.
- RN08 – Os créditos de aula não acumulam: os que não forem usados vencem junto com o período do plano.

### Premissas registradas durante o desenvolvimento
- **Valor da reserva:** valor fictício fixo de R$ 100,00 por hora, igual para todas as quadras e horários (coerente com a premissa de que o preço não varia por horário). O valor é copiado para a reserva no momento em que ela é criada.
- **Prazo de pagamento e expiração:** uma reserva PENDENTE que não for paga dentro do prazo passa para EXPIRADA e libera o horário. O prazo é o que vier antes: 30 minutos após a criação ou o início do jogo (uma reserva feita às 18:50 para as 19:00 vence às 19:00). Depois do prazo, o pagamento é recusado; o cliente precisa fazer uma nova reserva, porque o horário pode já ter sido reservado por outra pessoa.
- **Quem paga:** só o próprio cliente paga a sua reserva. O pagamento é simulado (nenhum dinheiro real é movimentado) e o valor vem sempre da reserva.
- **Cancelamento de reserva paga (reembolso por faixa de antecedência):** ao cancelar uma reserva CONFIRMADA, o valor devolvido depende de quanto tempo falta para o início do jogo, medido no momento em que o cancelamento é processado. Os percentuais são fictícios.

  | Antecedência | Reembolso | Pagamento fica |
  |---|---|---|
  | 24h ou mais (exatamente 24h já dá 100%) | 100% | ESTORNADO |
  | De 2h até menos de 24h (exatamente 2h ainda dá 50%) | 50% | ESTORNADO_PARCIAL |
  | Menos de 2h | 0%: a reserva é cancelada e libera o horário, mas sem reembolso | PAGO (o valor fica com a arena) |

  - Depois que o jogo começa, a reserva não pode mais ser cancelada.
  - Uma reserva PENDENTE (não paga) é cancelada sem reembolso, porque não há nada a devolver.
  - O valor devolvido fica registrado no pagamento (inclusive R$ 0,00) e nunca passa do valor pago. Ele é calculado sem arredondar para cima: 50% de R$ 99,99 dá R$ 49,99.
- **No-show:** só o ADMIN marca uma reserva CONFIRMADA como NO_SHOW, e só depois que o jogo termina, por até 24h. A janela começa exatamente no fim do jogo e fecha exatamente 24h depois: no instante das 24h já não dá mais para marcar. Os prazos são fictícios. O no-show não gera reembolso: a reserva já estava paga, o pagamento continua PAGO e o valor fica com a arena.
- **Reserva realizada:** uma reserva CONFIRMADA que chega a 24h depois do fim do jogo sem marcação de no-show passa para REALIZADA automaticamente. A regra vale na hora: se o ADMIN tentar marcar no-show depois do prazo, a reserva já é tratada como REALIZADA, mesmo que a rotina automática ainda não tenha passado.
- **Relatório de no-shows:** o ADMIN vê a lista de clientes com pelo menos 1 no-show (nome, e-mail, quantidade e data do último), do maior número de no-shows para o menor. A senha nunca aparece.
- **Ciclo de vida da reserva:**

  | De | Para | Quando |
  |---|---|---|
  | PENDENTE | CONFIRMADA | o cliente paga dentro do prazo |
  | PENDENTE | CANCELADA | o cliente ou o ADMIN cancela antes do início (sem reembolso) |
  | PENDENTE | EXPIRADA | o prazo de pagamento passa |
  | CONFIRMADA | CANCELADA | o cliente ou o ADMIN cancela antes do início (reembolso por faixa) |
  | CONFIRMADA | NO_SHOW | o ADMIN marca, entre o fim do jogo e 24h depois |
  | CONFIRMADA | REALIZADA | automaticamente, 24h depois do fim do jogo |

  CANCELADA, EXPIRADA, NO_SHOW e REALIZADA são estados finais. Só CANCELADA e EXPIRADA liberam o horário.

#### Planos de aula
- **Catálogo (valores fictícios):**

  | Plano | Aulas | Validade | Valor |
  |---|---|---|---|
  | Aula avulsa (AVULSO) | 1 | 30 dias | R$ 40,00 |
  | Mensal 1x por semana (MENSAL_1X) | 4 por mês | renova todo mês | R$ 120,00 por mês |
  | Mensal 2x por semana (MENSAL_2X) | 8 por mês | renova todo mês | R$ 200,00 por mês |
  | Pacote de 10 aulas (PACOTE_10) | 10 | 60 dias | R$ 350,00 |

- **Créditos de aula:** cada plano dá créditos de aula. Nesta etapa o sistema guarda só o saldo e a validade; o consumo de um crédito a cada aula vem junto com as turmas e a chamada.
- **Créditos não acumulam (RN08):** os créditos pertencem ao período do plano (a validade do pacote ou o mês do mensal) e vencem com ele. A sobra de um mês não passa para o seguinte.
- **Quem contrata:** o próprio aluno, que escolhe o plano e paga na hora pelo pagamento simulado. Se o pagamento for recusado, nada é contratado. O valor vem sempre do catálogo, e o contrato guarda o valor da contratação: se o preço do catálogo mudar, quem já contratou continua pagando o mesmo.
- **1 plano ativo por aluno (RN07):** para trocar de plano, o aluno espera o plano atual terminar. Duas contratações feitas ao mesmo tempo resultam em um único plano.
- **Validade do avulso e do pacote:** conta em dias corridos a partir do momento da contratação. Uma aula avulsa contratada em 10/12 às 14:00 vale até 09/01 às 14:00; exatamente às 14:00 de 09/01 já venceu.
- **Mês do plano mensal:** vai do momento da contratação até o mesmo dia e hora do mês seguinte, no horário de Brasília. Quando o mês seguinte não tem aquele dia, vale o último dia do mês, sem perder o dia original: um plano contratado em 31/01 renova em 28/02 (29/02 em ano bissexto), 31/03, 30/04 e assim por diante.
- **Renovação e pagamento do mensal:** o mensal renova sozinho todo mês e o novo mês já começa com os créditos. O aluno paga cada mês pelo sistema (não há cobrança automática no cartão). Quando há mais de um mês em aberto, o pagamento quita sempre o mais antigo.
- **Inadimplência:** cada mês vence 5 dias (tolerância fictícia) depois de começar. A partir desse instante, sem pagamento, o aluno fica inadimplente. Não há bloqueio automático: o aluno inadimplente continua com os créditos do mês. O ADMIN vê a lista de inadimplentes (RF05) com o nome, o e-mail, o plano, quantos meses estão em aberto, o valor devido e desde quando está vencido, do atraso mais antigo para o mais recente.
- **Cancelamento:** só o plano mensal pode ser cancelado, pelo aluno ou pelo ADMIN, e só com todos os meses pagos. O plano deixa de renovar e continua valendo até o fim do mês atual. Não há reembolso. A aula avulsa e o pacote não podem ser cancelados: eles terminam quando a validade acaba.
- **Ciclo de vida do plano do aluno (assinatura):**

  | De | Para | Quando |
  |---|---|---|
  | (nada) | ATIVA | o aluno contrata e o pagamento é aprovado |
  | ATIVA | ENCERRADA | avulso ou pacote: a validade acaba |
  | ATIVA | ATIVA, sem renovação | o aluno ou o ADMIN cancela um mensal em dia |
  | ATIVA, sem renovação | ENCERRADA | o mês em que o cancelamento foi feito termina |

  ENCERRADA é o estado final. "Inadimplente" não é um estado do plano: é uma situação calculada a partir dos meses vencidos e não pagos.

## 5. Glossário
- **Crédito de aula:** direito a participar de uma aula, dado pelo plano. Vence junto com o período do plano.
- **Inadimplente:** aluno com mensalidade do plano mensal vencida (mais de 5 dias depois do início do mês) e não paga.
- **No-show:** cliente que reservou e não compareceu. Se a reserva já foi paga,
  o dono não tem prejuízo; se não foi paga, o horário fica vago e a arena deixa de faturar.

## 6. Decisões de escopo
- O aviso de cancelamento por clima foi retirado do MVP, porque as quadras são
  cobertas e as aulas não são canceladas por chuva.
- Ficaram para depois: desfazer um no-show marcado por engano, penalidade para quem
  acumula no-shows e a confirmação de presença antes do jogo (RN04).
- Planos de aula, ficaram para depois: o consumo dos créditos (vem com as turmas e a chamada),
  reembolso ao cancelar um plano, troca de plano no meio do período, cadastro e edição de planos
  pelo ADMIN, cobrança automática no cartão a cada mês e bloqueio do aluno inadimplente.
