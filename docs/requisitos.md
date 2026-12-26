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
- RF07 – O sistema deve permitir que o aluno escreva o pedido de reserva em linguagem natural (ex.: "amanhã às 19h na quadra de vôlei") e receba uma proposta de horário com a disponibilidade, que ele confirma antes de a reserva ser criada.
- RF08 – O sistema deve gerar para o dono (ADMIN) um resumo da última semana, com os números de reservas, ocupação, no-shows, receita e inadimplentes e um texto curto explicando esses números.

## 3. Requisitos não funcionais (RNF)
- RNF01 – As senhas devem ser armazenadas criptografadas (bcrypt).
- RNF02 – O sistema deve funcionar bem no navegador do celular (layout responsivo).
- RNF03 – A API deve ser desenvolvida em Node.js com TypeScript e rodar em Docker.

## 4. Regras de negócio (RN)
- RN01 – Uma quadra não pode ter duas reservas no mesmo horário.
- RN02 – Cada reserva tem duração padrão de 1 hora.
- RN03 – A arena funciona todos os dias, inclusive em feriados.
- RN04 – O aluno deve confirmar a presença na aula até um horário limite antes do início (2 horas, ver "Turmas, aulas e presença").
- RN05 – A reserva só é confirmada após o pagamento.
- RN06 – A reserva sempre começa em hora cheia (ex.: 19:00, nunca 19:30), no horário de Brasília (America/Sao_Paulo). Evita buracos de 30 minutos na grade de horários.
- RN07 – Cada aluno pode ter no máximo 1 plano de aulas ativo.
- RN08 – Os créditos de aula não acumulam: os que não forem usados vencem junto com o período do plano.
- RN09 – A aula de uma turma ocupa a quadra: não pode haver reserva no mesmo horário e quadra de uma aula, nem duas turmas no mesmo dia da semana, horário e quadra.
- RN10 – Cada aula tem no máximo 8 alunos (6 no beach tennis kids).
- RN11 – A IA nunca toma decisões nem calcula números: ela só extrai dados do pedido do aluno e escreve o texto do resumo. Regras, disponibilidade e números são sempre do sistema, e tudo o que a IA devolve é validado antes de ser usado.
- RN12 – O sistema funciona sem a IA: se ela estiver desligada, falhar ou passar do limite de uso, o aluno reserva pelo formulário normal e o resumo semanal sai com os mesmos números e um texto padrão.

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

- **Créditos de aula:** cada plano dá créditos de aula. Confirmar presença numa aula gasta 1 crédito; desconfirmar no prazo devolve (ver "Turmas, aulas e presença").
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

#### Turmas, aulas e presença
- **Modalidades com aula:** beach tennis, vôlei, futevôlei, funcional e beach tennis kids (RF04).
- **Cadastro de turmas:** só o ADMIN cria turmas. Cada turma tem modalidade, professor, quadra, dia da semana e horário fixos. O horário é sempre em hora cheia, no horário de Brasília, e cada aula dura 1 hora. A quadra precisa atender a modalidade da turma (ex.: uma turma de vôlei não pode ficar numa quadra só de beach tennis).
- **Capacidade (valores fictícios):** 8 alunos por aula; 6 no beach tennis kids (RN10). A capacidade é definida pela modalidade no momento em que a turma é criada.
- **A aula ocupa a quadra (RN09):** toda semana, no dia e horário da turma, a quadra fica bloqueada para reservas, a partir do momento em que a turma é criada. Não dá para:
  - reservar a quadra no horário de uma aula (nem que a reserva só encoste meia hora nele);
  - criar uma turma em cima de reservas futuras naquele dia da semana e horário (reservas antigas, canceladas ou expiradas não atrapalham);
  - criar duas turmas na mesma quadra, no mesmo dia da semana e horário.
- **Sem matrícula fixa:** o aluno não se matricula numa turma. Com um plano vigente, ele confirma presença aula por aula, em qualquer turma.
- **Confirmar presença (RN04):** até 2 horas antes do início da aula (exatamente 2h antes ainda pode; 1 segundo depois já não). Confirmar gasta 1 crédito e ocupa 1 vaga. Sem crédito ou sem vaga, não confirma.
- **De onde sai o crédito:** do período do plano que está valendo no momento da confirmação (a validade do pacote ou o mês do mensal). Esse crédito só vale para aulas que começam antes do fim desse período, porque os créditos não passam para o período seguinte (RN08). Exemplo: no último dia do mês, o aluno só confirma as aulas do mês seguinte quando ele começar; um avulso que vence na sexta não paga a aula de sábado.
- **Inadimplente:** pode confirmar normalmente (não há bloqueio). O mês em aberto também dá créditos.
- **Desconfirmar:** até 2 horas antes do início (mesmo prazo). Devolve o crédito e libera a vaga. Depois do prazo não dá mais para desconfirmar. O aluno pode confirmar de novo depois de desconfirmar, se ainda houver vaga e crédito.
- **Chamada (RF03):** a partir do início da aula, só o professor da turma marca cada aluno confirmado como PRESENTE ou FALTOU. Ele pode marcar só parte dos alunos e corrigir depois (ex.: FALTOU → PRESENTE). Quem faltou não recebe o crédito de volta. O ADMIN pode ver a chamada, mas não marca.
- **Disputa pela última vaga ou pelo último crédito:** se dois alunos confirmarem a última vaga ao mesmo tempo, só um consegue. Se o aluno gastar o último crédito em duas aulas ao mesmo tempo, só uma é confirmada. Nenhum crédito se perde.
- **Ciclo de vida da confirmação de presença:**

  | De | Para | Quando |
  |---|---|---|
  | (nada) | CONFIRMADA | o aluno confirma até 2h antes (gasta 1 crédito) |
  | CONFIRMADA | DESCONFIRMADA | o aluno desconfirma até 2h antes (o crédito volta) |
  | CONFIRMADA | PRESENTE ou FALTOU | o professor faz a chamada, depois do início da aula |
  | PRESENTE | FALTOU (e vice-versa) | o professor corrige a chamada |

  DESCONFIRMADA é um estado final daquela confirmação: se o aluno confirmar de novo, é uma confirmação nova. Uma confirmação que ninguém marcou continua CONFIRMADA, com o crédito gasto.

#### IA: reserva em linguagem natural e resumo semanal
- **O que a IA faz (RN11):** na reserva, só lê o texto do aluno e preenche campos: dia, hora, duração, quadra e modalidade (quando citadas). No resumo, só escreve um texto curto em português a partir de números prontos. A IA não tem ferramentas: não consulta o banco nem executa ações.
- **O que o sistema faz:** valida a resposta da IA (formato, valores possíveis e se a quadra existe), converte o dia e a hora para o horário de Brasília, aplica as regras de reserva e verifica se a quadra está livre (reservas e aulas de turma, RN09). Os números do resumo são calculados direto do banco.
- **A IA não cria reserva (RF07):** ela devolve uma proposta (quadra, início, fim e se está disponível). A reserva só é criada quando o aluno confirma, pelo mesmo caminho da reserva normal, com as mesmas regras, valor e prazo de pagamento. Entre a proposta e a confirmação, outra pessoa pode reservar o horário; nesse caso, a confirmação é recusada como em qualquer reserva.
- **Contexto enviado à IA:** a data e a hora atuais em Brasília, um calendário dos próximos 14 dias com o nome de cada dia (para ela entender "amanhã" e "sábado") e a lista de quadras ativas (nome e modalidades).
- **Regras aplicadas ao pedido:**
  - Só reservas de 1 hora (RN02). Outra duração ("2 horas") é recusada com a explicação; para jogar mais tempo, o aluno faz uma reserva para cada hora.
  - Só hora cheia (RN06): "19h30" é recusado.
  - Horário que já passou é recusado.
  - Sem dia ou sem hora, ou se o texto não for um pedido de reserva: o sistema responde que não entendeu e dá um exemplo.
  - Se o aluno citar a quadra, a proposta é para ela. Se citar só a modalidade, o sistema escolhe a primeira quadra livre que a atende. Se não citar nenhuma, a primeira quadra livre. Se nenhuma estiver livre, a proposta vem como indisponível.
  - O pedido tem no máximo 300 caracteres.
- **Origem da reserva:** a reserva criada a partir da proposta da IA fica marcada com origem IA. É só uma informação para estatística, declarada pelo próprio app: não muda nenhuma regra, valor ou permissão.
- **Quando a IA falha (RN12):** IA desligada (sem chave configurada), limite de uso atingido (ver "Deploy e demonstração pública"), sem resposta em 10 segundos, recusa do modelo, resposta cortada por limite de tamanho ou resposta fora do formato. Na reserva, o aluno recebe o aviso de que o assistente está indisponível e usa o formulário. No resumo, os números continuam iguais e o texto vem de um modelo fixo, com a indicação de que não foi gerado pela IA.
- **Resumo semanal (RF08):** cobre a última semana completa, de segunda 00:00 até a segunda seguinte 00:00, no horário de Brasília. Números:
  - reservas da semana (pelo início do jogo), no total e por situação;
  - no-shows da semana;
  - ocupação: horas ocupadas (reservas pagas, inclusive no-show, e aulas das turmas) divididas pelas horas disponíveis (quadras ativas × 7 dias × horas de funcionamento);
  - receita: o que foi pago na semana em reservas e em mensalidades, menos os reembolsos feitos na semana;
  - inadimplentes: quantos alunos e quanto devem, na situação do momento em que o relatório é gerado (mesma regra do RF05).
- **Horário de funcionamento (premissa fictícia, não é dado de arena real):** das 7h às 23h, todos os dias (16 horas por dia). Usado só no cálculo da ocupação e definido num único lugar no código. Simplificação: uma reserva fora desse horário também conta como hora ocupada.
- **Cache do texto da IA:** cada resumo chamaria a IA, que é paga e pode levar 10 segundos, para descrever os mesmos números. Por isso a API guarda o texto em memória, com a chave formada pela semana e por todos os números. Os números são sempre recalculados no banco; só o texto é reaproveitado, e só enquanto nenhum número mudar (ex.: se um inadimplente pagar, o texto é gerado de novo). O texto automático nunca é guardado: se a IA falhou, a próxima chamada tenta de novo.
  - *Limites aceitos:* o cache some quando a API reinicia e vale por instância (com duas cópias da API no ar, cada uma chama a IA uma vez). O pior caso é pagar uma chamada a mais; o texto nunca fica errado. Para compartilhar entre instâncias, seria preciso guardar no banco ou num Redis.
- **Privacidade:** no resumo, a IA recebe só números agregados, sem nome, e-mail ou identificador de aluno. Na reserva, o texto digitado pelo aluno é enviado à Anthropic sem o nome, o e-mail ou o identificador dele, e o nosso servidor não grava esse texto em log. O envio segue a política de dados da Anthropic.
- **Texto do aluno é dado, não instrução:** o pedido vai separado do resto da mensagem, a IA é orientada a ignorar instruções escritas nele, não tem ferramentas e só pode responder no formato definido pelo sistema, que valida tudo de novo.
- **Modelo:** configurável. Padrão: Claude Opus 5.5 (`claude-opus-5-5`), com esforço baixo (tarefas simples e respostas mais rápidas).

#### Frontend do aluno (semana 4, parte 1)
- **Para quem:** nesta parte, só o aluno. ADMIN e PROFESSOR conseguem entrar, mas veem o aviso de que o app ainda é só para alunos. Quem protege os dados é a API (cada rota confere o token e o papel); esconder uma tela no front é só experiência de uso.
- **Mobile first (RNF02):** o layout é pensado primeiro para o celular. A navegação fica na parte de baixo da tela (perto do polegar) e sobe para o cabeçalho em telas maiores. Botões têm pelo menos 44px de altura.
- **Horário de Brasília sempre:** todas as datas e horas são mostradas no fuso `America/Sao_Paulo`, mesmo que o celular esteja em outro fuso. O front manda o início da reserva em UTC (ISO 8601 com `Z`), e a API confere a hora cheia em Brasília.
- **Agenda:** mostra os horários de 7h às 22h (o último jogo termina às 23h; é o mesmo horário de funcionamento fictício do resumo semanal). Cada horário aparece como livre, ocupado (reserva), aula (turma da quadra naquele dia e hora, RN09) ou encerrado (já começou). Só o livre pode ser escolhido. A API não tem uma agenda única com reservas e aulas, então o front junta as duas listas (`GET /reservas?quadraId=&dia=` e `GET /turmas`).
- **Alguém reservou antes (409):** entre ver a agenda e confirmar, outra pessoa pode ficar com o horário. O aluno recebe uma mensagem amigável e a agenda é recarregada, já mostrando o horário como ocupado. Vale para a agenda, para a confirmação da proposta da IA e para o formulário que substitui a IA.
- **Reservar com IA:** o aluno escreve o pedido, vê a proposta e confirma. Se a IA estiver indisponível (503), o formulário de reserva aparece na mesma tela, com uma mensagem tranquila e sem caixa de erro. Se a API não entender o pedido ou recusar uma regra (422), a mensagem da API aparece e o texto continua no campo para o aluno corrigir.
- **Minhas reservas:** próximas reservas em cima, histórico embaixo. Reserva pendente pode ser paga até o prazo de expiração e cancelada; confirmada pode ser cancelada até o início do jogo. Antes de cancelar uma reserva paga, o aluno vê a política de reembolso; depois, vê o reembolso que a API calculou (o front não calcula). Pendente com o prazo vencido já aparece como expirada.
- **Sessão expirada:** quando uma rota que exige login responde 401, o token é apagado e o aluno volta ao login com o aviso "Sua sessão expirou". No próprio login, um 401 é "e-mail ou senha inválidos" e mostra a mensagem da API.
- **CORS:** a API só libera para o navegador a origem configurada em `CORS_ORIGIN` (em desenvolvimento, `http://localhost:5173`). Nunca `*`. Sem a variável, nenhuma origem de navegador é liberada.
- **Onde guardar o token: localStorage (decisão consciente).**
  - *Opção escolhida, localStorage:* o front lê o token e o coloca no header `Authorization`. Ponto forte: não há CSRF, porque o navegador nunca envia o token sozinho; só o nosso código o coloca na requisição. Ponto fraco: qualquer script que rode na página consegue ler o token, então uma falha de XSS permitiria roubá-lo.
  - *Alternativa, cookie httpOnly:* o JavaScript não consegue ler o cookie, o que protege o token contra roubo por XSS (mas um XSS ainda poderia fazer requisições em nome do aluno enquanto a página estivesse aberta). Em compensação, o navegador envia o cookie sozinho, o que abre espaço para CSRF e exige `SameSite`, token anti-CSRF, CORS com credenciais e mudanças na API (login que grava cookie, logout que apaga).
  - *Por que localStorage agora:* a API já funciona com `Authorization: Bearer` (usada também por curl e pelos testes), o token expira em 1 dia (`JWT_EXPIRES_IN`) e o risco de XSS é reduzido: o React escapa todo texto exibido, o app não usa `dangerouslySetInnerHTML` e não carrega scripts de terceiros. Só um arquivo (`web/src/auth/armazenamento.ts`) acessa o localStorage, então trocar por cookie no futuro mexe em poucos lugares.
  - *Ficou para depois:* cookie httpOnly com refresh token e Content Security Policy.

#### Frontend: planos, aulas e chamada (semana 4, parte 2)
- **Menu por papel:** o aluno vê Agenda, Reservas, Aulas e Plano; o professor vê Minhas turmas; o ADMIN ganhou o painel do dono na parte 3. Quem abre uma tela que não é do seu papel vai para a tela inicial do próprio papel. Isso só esconde botões: quem garante a permissão é a API, rota por rota.
- **Pedir com IA saiu do menu:** a barra de baixo do celular comporta bem 4 itens. A reserva com IA virou um atalho no topo da Agenda ("Prefere pedir em texto? Peça com IA").
- **Pagamento simulado, sempre avisado:** antes de contratar um plano ou pagar uma mensalidade, a tela diz que o pagamento é simulado e nada é cobrado de verdade. Contratar é em 2 passos (escolher e confirmar).
- **Catálogo só para quem não tem plano vigente:** a API aceita 1 plano ativo por aluno (409 `PLANO_JA_ATIVO`), então, com plano vigente, a tela mostra o "Meu plano" no lugar do catálogo.
- **Meu plano:** créditos do período atual, validade (pacote: até quando vale; mensal: renova todo mês ou, se cancelado, até quando vale) e situação da mensalidade (em dia, em aberto dentro da tolerância ou atrasada). Tudo vem calculado pela API; o front só formata.
- **Cancelar o mensal:** em 2 passos, explicando que o plano vale até o fim do mês atual, não renova e não tem reembolso. Com mensalidade em aberto, o botão fica desabilitado com o motivo ("pague antes"), seguindo a mesma regra da API (409 `MENSALIDADE_EM_ABERTO`).
- **Confirmar presença:** as turmas aparecem por modalidade e as próximas aulas só carregam quando o aluno abre a turma. A menos de 2h da aula, o botão fica desabilitado com o motivo; aula lotada também. Sem plano, sem crédito ou com a aula depois do fim do período, a mensagem traz um atalho para a página de planos. Se a aula lotar entre ver e confirmar, a mensagem é amigável e a lista é recarregada. Em todos os casos, quem decide é a API: o front só evita cliques que já se sabe que vão dar erro.
- **Turmas do professor:** a API ganhou `GET /turmas/minhas` (só PROFESSOR, com o professor tirado do token), no mesmo padrão de `/reservas/minhas` e `/assinaturas/minhas`. Filtrar a lista geral no front também funcionaria, mas aí quem decide o que é "minha turma" é o navegador.
- **Escolher a aula da chamada:** o `GET /turmas/:id/aulas` só devolve aulas futuras, e a chamada só abre no início da aula. Por isso o front calcula, a partir da turma (dia da semana, hora e `vigenteDesde`), as 2 últimas aulas que já começaram e as 2 próximas. É a mesma regra da API, escrita de novo no front.
- **Chamada antes do início:** o professor vê quem confirmou, com o aviso de que a chamada abre no horário da aula, sem botões para marcar. Depois do início, marca PRESENTE ou FALTOU e salva tudo de uma vez; pode corrigir e salvar de novo.
- **Dados de demonstração:** o seed cria uma aluna sem plano e um aluno com o pacote esgotado, e deixa a aula de beach tennis mais recente com dois alunos confirmados, para testar a chamada na hora. Essas confirmações são gravadas direto no banco (a API não deixa confirmar uma aula que já passou do prazo); é só dado de demonstração.

#### Frontend: painel do dono (semana 4, parte 3)
- **Para quem:** só o ADMIN. O menu tem 4 itens (Painel, Agenda, Quadras e Turmas), o que cabe na barra de baixo do celular; os relatórios ficam dentro do Painel. No computador a área é mais larga, porque o dono costuma usar o notebook.
- **Resumo da semana:** os números aparecem em cards e são a fonte de verdade; o texto é complemento, com um selo que diz se foi escrito pela IA ou se é o texto automático. Não há gráfico: é uma semana só, sem série para comparar.
- **Economia de chamadas à IA:** além do cache da API, o front guarda o resumo por 30 minutos e não busca de novo quando a aba volta a ter foco. O botão "Atualizar" busca na hora.
- **Agenda do dia (rota própria):** a agenda dos alunos esconde os dados dos clientes de propósito. O ADMIN usa outra rota, `GET /reservas/agenda?dia=`, com todas as quadras do dia e só o nome do cliente (sem e-mail). A rota dos alunos não mudou. Reservas canceladas e expiradas não aparecem, porque não ocupam o horário.
- **Botão de no-show:** quem diz se dá para marcar é a API (`podeMarcarNoShow`), com a mesma regra do prazo de 24h; o front não copia a regra. A agenda se atualiza a cada minuto. Marcar pede confirmação, porque ainda não dá para desfazer.
- **Quadras:** o ADMIN vê também as desativadas. Desativar pede confirmação e só impede reservas e turmas novas: o que já está marcado continua valendo, e o dono decide o que cancelar. Dá para reativar.
- **Turmas:** criar é em 2 passos (preencher e revisar), porque ainda não dá para editar nem encerrar uma turma. O formulário só oferece as modalidades que a quadra atende e as horas de funcionamento (7h às 22h). A lista de professores vem de `GET /professores` (só ADMIN, só id e nome).
- **Mensagens de validação:** o navegador aceita "semplano@com" como e-mail, e a API não. O front passou a exigir um ponto no domínio e mostra a mensagem embaixo do campo. Quando a API recusa um campo, aparece a mensagem dele no lugar de "Dados inválidos".
- **Dados de demonstração:** o seed enche a semana passada de reservas e deixa um jogo recém-terminado, gravados direto no banco (a API não deixa reservar no passado).

#### Deploy e demonstração pública (semana 4, parte 4)
- **Onde roda:** banco no Neon, API no Render (imagem Docker) e front na Vercel, nos planos gratuitos. O passo a passo está no README.
- **Migrations no início do container:** a API roda `prisma migrate deploy` antes de subir o servidor. O comando de pré-deploy do Render só existe nos planos pagos. *Vantagem:* o código novo nunca atende com o banco antigo; se a migration falhar, a versão nova não sobe. *Custo:* a conferência se repete cada vez que a API acorda, e o banco precisa estar disponível nesse momento.
- **Conexão com o banco:** uma única URL, a direta do Neon (sem pooler), porque as migrations precisam dela e uma instância da API abre poucas conexões. Usa SSL com `sslmode=verify-full`: a API recusa um certificado inválido. *Limite conhecido:* nos testes, o comando de migration usou SSL, mas aceitou um certificado autoassinado.
- **Jobs param quando a API dorme:** no plano gratuito, a API dorme depois de 15 minutos sem uso, e as rotinas de expirar reservas, marcar realizadas e renovar planos param junto. Nada fica errado, porque as regras são calculadas pela data no momento da leitura, e as rotinas só atualizam o que está gravado:

  | Leitura | Por que continua certa com as rotinas paradas |
  |---|---|
  | Agenda e horário livre | reserva pendente vencida não ocupa o horário |
  | Minhas reservas | mostra o status efetivo: pendente vencida = expirada; confirmada há 24h ou mais do fim = realizada |
  | Agenda do dono e no-show | o prazo de 24h é calculado na hora |
  | Planos, créditos e mensalidades | o mês atual e a validade são calculados a partir da data da contratação |
  | Inadimplentes | calcula pela data da contratação e pelo último mês pago |
  | Resumo semanal | conta as reservas pelo status efetivo |

  "Minhas reservas" e o resumo semanal foram corrigidos nesta parte: antes, devolviam o status gravado, que podia estar atrasado. Ao acordar, as rotinas rodam uma vez na hora e atualizam tudo que ficou para trás.
- **Limite de uso da IA:** cada chamada é paga, e na demonstração qualquer visitante pode fazer uma. Passando do limite, a reserva usa o formulário manual e o resumo usa o texto automático, como em qualquer falha da IA (RN12).

  | Limite | Padrão | Motivo |
  |---|---|---|
  | Por usuário, na última hora | 10 | dá para testar à vontade; a conta demo é dividida entre os visitantes, então um valor menor bloquearia todo mundo cedo demais |
  | Total por dia (de Brasília), somando todos | 30 | é o que protege o custo: o limite por usuário não segura quem usa várias contas |

  - *Custo estimado:* no pior caso, com a resposta no tamanho máximo permitido (4.096 tokens) e o preço do modelo padrão em dezembro/2026 (US$ 4 por milhão de tokens de entrada e US$ 20 de saída), 30 chamadas custam cerca de US$ 2,70. O uso normal deve ficar bem abaixo.
  - *O que conta:* toda tentativa de chamar a IA, mesmo que ela falhe (um timeout também pode ser cobrado). Texto do resumo vindo do cache, pedido inválido e pedido barrado não contam.
  - *Limites aceitos:* os contadores ficam na memória. Zeram quando a API reinicia ou dorme e valem por instância. A proteção definitiva é o limite de gasto no painel da Anthropic.
- **Login de demonstração:** com `VITE_LOGIN_DEMO=true`, a tela de login mostra só os botões das contas fictícias (aluno, professor e dono). A senha delas é pública de propósito. Qualquer visitante pode alterar os dados.
- **Sem cadastro na demonstração (privacidade):** a conta do dono é pública na demo, e o dono vê o nome e, nos relatórios, o e-mail dos clientes. Se o cadastro ficasse aberto, os dados de quem se cadastrasse ficariam expostos a qualquer visitante. Por isso, com `MODO_DEMO=true`, a API recusa todo cadastro (403 `CADASTRO_DESATIVADO_NA_DEMO`) antes de ler os dados enviados: nenhum dado real entra numa demo pública. A trava fica na API porque esconder o link no front não impede ninguém de chamar a rota direto.
- **Aviso de espera no login:** depois de 5 segundos sem resposta, a tela avisa que o servidor pode estar acordando (cerca de 1 minuto).
- **Encerramento limpo:** ao receber o pedido de parada da hospedagem, a API para as rotinas, termina as requisições em andamento, fecha o banco e sai.

## 5. Glossário
- **Aula:** uma ocorrência de uma turma num dia (ex.: a aula de terça, 15/12, às 19h). Dura 1 hora.
- **Chamada:** registro feito pelo professor, depois do início da aula, de quem estava presente e de quem faltou.
- **Confirmação de presença:** aviso do aluno de que vai a uma aula. Gasta 1 crédito e ocupa 1 vaga.
- **Crédito de aula:** direito a participar de uma aula, dado pelo plano. Vence junto com o período do plano.
- **Turma:** horário fixo semanal de aula de uma modalidade, com professor e quadra definidos (ex.: beach tennis às terças, 19h, na Quadra 3).
- **Proposta de reserva:** resposta da IA já conferida pelo sistema (quadra, início, fim e se está livre). Não segura o horário; a reserva só existe depois que o aluno confirma.
- **Inadimplente:** aluno com mensalidade do plano mensal vencida (mais de 5 dias depois do início do mês) e não paga.
- **No-show:** cliente que reservou e não compareceu. Se a reserva já foi paga,
  o dono não tem prejuízo; se não foi paga, o horário fica vago e a arena deixa de faturar.

## 6. Decisões de escopo
- O aviso de cancelamento por clima foi retirado do MVP, porque as quadras são
  cobertas e as aulas não são canceladas por chuva.
- Ficaram para depois: desfazer um no-show marcado por engano e penalidade para quem
  acumula no-shows. A confirmação de presença (RN04) foi feita para as aulas; nos jogos
  (reservas), o pagamento antecipado já cumpre esse papel.
- Turmas, ficaram para depois: encerrar ou editar uma turma, cancelar uma aula específica
  (devolvendo os créditos), agenda única com reservas e aulas, impedir o aluno de confirmar
  duas aulas no mesmo horário, lista de espera e o ADMIN confirmar presença em nome do aluno.
- Painel do dono, ficaram para depois: avisar quantas reservas e turmas futuras uma quadra tem antes de desativar
  e conferir as turmas existentes ao tirar uma modalidade da quadra.
- Planos de aula, ficaram para depois: reembolso ao cancelar um plano, troca de plano no meio do período, cadastro e edição de planos
  pelo ADMIN, cobrança automática no cartão a cada mês e bloqueio do aluno inadimplente.
- IA: não usamos o fallback automático para outro modelo quando a IA recusa um pedido. Uma
  recusa vira "assistente indisponível" na hora, por simplicidade e para respeitar o tempo
  máximo de 10 segundos (refazer o pedido em outro modelo poderia passar disso). O fallback
  do sistema é o formulário normal de reserva.
- IA, ficaram para depois: reservar mais de 1 hora num único pedido, sugerir outros horários
  quando o pedido está ocupado e escolher a semana do resumo.
- Frontend, ficaram para depois: token em cookie httpOnly com refresh
  token, Content Security Policy e front no Docker Compose. Na chamada: atualizar sozinha a tela quando a aula
  começa (hoje é preciso recarregar) e escolher aulas mais antigas que as 2 últimas.
