# Convocados

[English](README.md) · **Português**

Organiza os jogos da semana com o teu grupo: futebol, futsal, padel, ténis, basquetebol e voleibol.
Crias o jogo, partilhas um link e cada um confirma. O Convocados trata das vagas, da lista de espera, das
equipas equilibradas e de quem já pagou.

[![CI](https://github.com/PedroPinho17/convocados/actions/workflows/ci.yml/badge.svg)](https://github.com/PedroPinho17/convocados/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-monorepo-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-API-E0234E?logo=nestjs&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-React%20Native-000020?logo=expo&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-tempo%20real-010101?logo=socketdotio&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-testes%20no%20browser-2EAD33?logo=playwright&logoColor=white)

<p align="center">
  <img src="docs/media/demo.gif" alt="Demo de um jogo de padel: à direita, um jogador abre o convite no telemóvel e fica com a última das 4 vagas; à esquerda, a lista do organizador passa sozinha a 4/4, o organizador faz duas equipas de dois e marca o jogador como pago, e o telemóvel mostra 'pago' logo a seguir" width="900">
</p>
<p align="center"><sub>Um jogo de padel: organizador no computador (esquerda) e jogador no telemóvel (direita), em tempo real ·
<a href="docs/media/demo.mp4">vídeo em melhor qualidade (.mp4)</a> · todos os nomes são fictícios</sub></p>

## Experimenta

**[convocados-web.onrender.com](https://convocados-web.onrender.com)**

**[Descarregar para Android](https://github.com/PedroPinho17/convocados/releases/latest/download/convocados.apk)** (Android 8+; no iPhone usa a versão web)

1. Cria uma conta e um jogo.
2. Abre o link de convite do jogo noutro browser (ou no telemóvel) e confirma com uma segunda conta.
3. Repara nos dois ecrãs: a lista, as equipas e os pagamentos atualizam sem recarregar a página.

API: [convocados-api.onrender.com/health](https://convocados-api.onrender.com/health).
Os dois estão no plano gratuito do Render, por isso o primeiro pedido depois de algum tempo parado pode demorar
cerca de um minuto, enquanto os servidores acordam.

## Screenshots

| Claro | Escuro |
|---|---|
| ![Os meus jogos: futebol, voleibol, padel, ténis e basquetebol, com o atalho para os grupos e o formulário de jogo novo (à mão, colar ou por voz)](docs/media/games-desktop.png) | ![Os meus jogos em modo escuro](docs/media/games-desktop-dark.png) |
| ![Um jogo do grupo com 9 de 10 confirmados, pagamentos, QR do convite e previsão de comparecimento](docs/media/game-desktop.png) | ![O mesmo jogo em modo escuro](docs/media/game-desktop-dark.png) |
| ![Página do grupo com o cartão «Melhor horário e campo»: quinta-feira às 21:00, 95% de ocupação, no Pavilhão Municipal de Arrifana, e o botão «Criar jogo neste horário»](docs/media/group-desktop.png) | ![A página do grupo em modo escuro](docs/media/group-desktop-dark.png) |
| <img src="docs/media/games-mobile.png" alt="Os meus jogos no telemóvel" width="300"> | <img src="docs/media/games-mobile-dark.png" alt="Os meus jogos no telemóvel, modo escuro" width="300"> |
| <img src="docs/media/game-mobile.png" alt="O jogo no telemóvel" width="300"> | <img src="docs/media/game-mobile-dark.png" alt="O jogo no telemóvel, modo escuro" width="300"> |
| <img src="docs/media/group-mobile.png" alt="O melhor horário e campo do grupo no telemóvel" width="300"> | <img src="docs/media/group-mobile-dark.png" alt="O melhor horário e campo do grupo no telemóvel, modo escuro" width="300"> |

| Assistente | Criar jogo por voz |
|---|---|
| ![Assistente: o pedido «Marca um jogo sexta às 21h no pavilhão de Arrifana, somos 10, 40 euros» e o cartão de rascunho com dia, hora, local, grupo, vagas e custo, pronto a confirmar](docs/media/assistant-desktop.png) | ![Separador «Por voz» do Novo jogo: a transcrição editável da gravação e o botão «Criar rascunho»](docs/media/voice-desktop.png) |

![Página inicial](docs/media/home.png)

## O que faz

- **Convite por link ou QR code.** O link abre a versão web, por isso quem não tem a app também entra.
- **Confirmar e desistir, com lista de espera automática.** Quando alguém desiste, o primeiro da fila entra e
  recebe uma notificação.
- **Atualizações em tempo real.** Todos os ecrãs abertos mostram a mesma lista assim que alguém confirma ou
  desiste.
- **Equipas equilibradas num clique.** Os jogadores avaliam-se de 1 a 5, em privado; o organizador gera duas
  equipas com a força mais parecida possível (ver abaixo).
- **Pagamentos.** O custo do campo é dividido pelos confirmados; o organizador marca quem pagou e vê quanto falta.
- **Grupos.** Um grupo são as mesmas pessoas de todas as semanas. Os jogos do grupo aparecem a todos os membros,
  e cada jogo novo avisa toda a gente.
- **Lembretes e notificações** no Android (push para eventos, notificações locais para os lembretes antes do jogo).
- **Pesquisa de campos** a partir do OpenStreetMap, ou o local escrito à mão.
- **Colar a mensagem do WhatsApp** ("quinta às 21h no pavilhão, somos 10, 30€") e o formulário fica preenchido.
  Se a IA não estiver disponível, o formulário normal está sempre lá.
- **O básico da conta:** recuperar a password por email, apagar a conta e página de privacidade.
- **Perfil de jogador.** Posição e pé preferidos, cidade, bio e estatísticas a partir dos jogos já
  jogados (jogos, organizados, média de avaliações depois do kick-off, últimos cinco jogos). Edita o
  teu em `/profile`; o de outro jogador abre a partir da lista do jogo em `/players/[id]` (sem email).

### Perfil

Cada jogador tem um perfil opcional sobre o nome da conta: posição preferida no campo
(GR / Defesa / Médio / Avançado / Qualquer), pé preferido, cidade e uma bio curta. As estatísticas
vêm das participações e avaliações que já existem — sem dados duplicados. O perfil público nunca
mostra o email nem outros dados privados.

### Funcionalidades de IA

Groq no plano gratuito (a mesma quota diária do «colar mensagem»): depois de o organizador
registar o resultado A–B, pode gerar uma crónica curta em pt-PT (ou outra vez, a contar para a
quota) e copiar ou partilhar no WhatsApp. À parte, um modelo logístico leve na API estima o
comparecimento dos confirmados a partir do histórico (taxa de presença, antecedência, dia, hora,
jogos do grupo) e avisa se o jogo pode não encher.

### Assistente com IA (tool calling)

**Pergunta ao Convocados** (`POST /ai/assistant`, web `/assistente`, ecrã Assistente no telemóvel) usa o
mesmo modelo Groq gratuito (`llama-3.3-70b-versatile`), a mesma chave, quota diária e limites de pedidos
que o «colar mensagem». O modelo pode chamar estas ferramentas (cada uma corre como o utilizador autenticado
e reutiliza os serviços e as regras de permissão já existentes):

- `get_my_stats` — jogos, V/E/D, golos da equipa quando conhecidos, taxa de presença
- `list_my_games` — jogos próximos ou passados
- `get_game_details` — jogadores, equipas, resultado; flags de pagamento só para o organizador
- `who_has_not_paid` — só o organizador
- `find_venues` — pesquisa de campos por texto/cidade
- `draft_game` — devolve só uma ação `create_game_draft`; nunca cria o jogo (o cliente confirma no endpoint normal)
- `get_group_best_slot` — melhor dia/hora e campo do grupo a partir da ocupação histórica; recebe o nome do grupo como o utilizador o diz (procurado só nos grupos dele) ou o id (só membros; sem inventar dados)

Segurança: no máximo 4 chamadas a ferramentas por pedido; argumentos validados com Zod; nunca se enviam emails,
tokens nem dados privados de outros utilizadores ao LLM; respostas em pt-PT (ou inglês se a pergunta for em inglês).
Registam-se o nome da ferramenta e a latência, nunca o conteúdo das mensagens.

### Melhor dia, hora e campo

`GET /groups/:id/best-slot` (só membros: 403 para quem não é, 404 se o grupo não existe) agrupa os
jogos passados e não cancelados por dia da semana e hora local exata (`HH:MM`, Europe/Lisbon) e só conta
os jogadores confirmados. Ordenação: um horário com pelo menos 2 jogos fica sempre à frente de um jogo
isolado, por isso um jogo a 100% nunca ganha a um jogo semanal a 95%; depois a taxa média de ocupação
(confirmados / vagas), o número de jogos e a recência. Os campos ordenam-se da mesma forma e só contam
jogos ligados a um campo (`venueId`). Devolve o melhor dia/hora (ex.: «Quinta-feira às 21:30»), o melhor
campo e até três opções. Com menos de 3 jogos passados → `enoughData: false` e sugestões a null. Só
SQL/estatísticas — sem custo de LLM. A ferramenta do Assistente `get_group_best_slot` reutiliza o mesmo
serviço. Nas páginas do grupo (web e telemóvel) há o cartão «Melhor horário e campo» com «Criar jogo
neste horário», que pré-preenche o Novo jogo com a próxima ocorrência desse dia e hora (sempre no
futuro, certa na mudança de hora) e o melhor campo.

### Criar jogo por voz

Na web (`/assistente` e o ecrã de criar jogo) e no telemóvel (Assistente / Novo jogo → Por voz) podes
gravar um clip curto (a app pára aos 60 s; a API aceita no máximo 3 MB, cerca de 60 s de voz). O fluxo é:

1. `POST /ai/transcribe` — multipart `audio` (um ficheiro; webm/ogg/m4a/mp3/wav) → Groq Whisper
   (`whisper-large-v3-turbo`, idioma `pt`) → `{ text }`. Mesma autenticação, quota diária e limite 10/min do
   assistente. Ficheiros maiores recebem 413 em português. O áudio e a transcrição completa nunca são registados.
2. Rever/editar a transcrição.
3. `POST /ai/parse-game` — body `{ text, groupId? }` reutiliza o caminho `draft_game` do assistente (datas
   relativas com `resolveRelativeWhen` em Europe/Lisbon, matching de campos/grupos) e devolve uma ação
   `create_game_draft` para o cartão de rascunho existente. Campos em falta ficam vazios; nada é inventado.
   O `groupId` é verificado (404/403) antes de gastar quota ou chamar o Groq. Se o modelo falhar, devolve 502
   em vez de um rascunho vazio.
4. Confirmar com o `POST /games` normal, ou **Editar** para abrir o rascunho no formulário à mão.

Um jogo por voz gasta **2** pedidos da quota diária de IA (`AI_DAILY_LIMIT`): um para transcrever e outro para
o rascunho. Os dois endpoints enviam os pedidos que sobram hoje no cabeçalho `X-AI-Remaining`, e as apps mostram-no.
Sem `GROQ_API_KEY`, ambos os endpoints devolvem a mesma mensagem amigável «IA não está ligada» do assistente.

### Rating dos jogadores (Elo)

Quando o organizador grava o resultado (`PATCH /games/:id/result`) e há equipas A/B, o Elo
competitivo de cada jogador (1000 por defeito, por desporto) actualiza-se na mesma transação: o
rating da equipa é a média dos jogadores, a expectativa usa a fórmula clássica (escala 400), K é
32 nos primeiros 10 jogos contados e depois 20, com um multiplicador opcional pela diferença de
golos (máximo 1,5). Editar o resultado reverte os deltas desse jogo antes de aplicar os novos
(`player_rating` + `rating_history`). `GET /users/:id/rating-history?sport=` devolve números e
datas seguros para o gráfico do perfil.

### Equipas equilibradas

A força das equipas mistura o Elo (na escala 1–5) com a média Bayesian das avaliações de pares
(`(soma + prior×3) / (n + 3)`); com menos de 5 jogos Elo contados, pesa mais a Bayesiana.
O botão «Gerar equipas equilibradas» faz um snake draft e depois pesquisa local (trocas) para
minimizar a diferença de força; as posições preferidas (no máximo um GR por equipa, espalhar
DEF/MID/FWD) são só preferências suaves. «Gerar outra vez» usa uma semente nova para outra
divisão ainda equilibrada. Quem está na sala do jogo vê o resultado em tempo real.

App Android com Expo; quem usa iPhone entra pela versão web (sem a taxa da App Store).

## Destaques técnicos

- **Sem vagas a mais, mesmo com pedidos em simultâneo.** Confirmar tranca a linha do jogo (`SELECT … FOR UPDATE`)
  dentro de uma transação, conta os confirmados e decide entre "confirmado" e "em espera". Um teste de ponta a
  ponta dispara 20 confirmações em paralelo contra um Postgres real e verifica que as vagas nunca são excedidas.
- **A lista de espera mantém a ordem de chegada** depois de desistências (a posição é `MAX(position) + 1`, não
  uma contagem), com um teste de regressão.
- **Cookies no mesmo site com dois domínios.** A web e a API estão em domínios diferentes do Render, por isso a
  web fala com a API por um proxy próprio em `/api/*` e o cookie da sessão fica no site da web. O socket do tempo
  real liga direto à API com um token curto e assinado.
- **Limite de tentativas por pessoa, mesmo atrás do proxy.** Login aceita 10 tentativas por minuto por IP
  (registo 30); o proxy envia o IP de quem pede com um segredo partilhado, por isso um cabeçalho falsificado
  não fura o limite.
- **Lembretes como notificações locais.** O alojamento gratuito da API adormece e um cron no servidor podia
  falhar a hora; os lembretes são agendados no telemóvel e voltam a ser agendados ao abrir a app. O push do
  servidor fica só para eventos.
- **IA que não estraga a app.** A mensagem colada vai ao Groq com um schema Zod; cada campo é validado sozinho,
  com uma quota de 10 pedidos por dia por utilizador, timeout de 15 segundos e o formulário manual como recurso.
- **Testado no CI em cada push:** lint, typecheck, testes unitários e de componentes (shared, API, web, mobile),
  testes de ponta a ponta da API com Postgres, verificação de que as migrações batem certo com as entidades, e
  testes no browser com Playwright, com a web e a API em sites diferentes, como em produção.

## Stack

| Parte | Tecnologia |
|---|---|
| Mobile | Expo, React Native, Expo Router, Expo Notifications |
| Web | Next.js 16, React 19, Tailwind CSS 4 |
| API e tempo real | NestJS, Socket.IO, TypeORM |
| Base de dados | PostgreSQL |
| Partilhado | Tipos TypeScript e schemas Zod (`packages/shared`), entidades (`packages/db`) |
| IA | Groq (`llama-3.3-70b-versatile`) |
| Email | Resend |
| Monorepo e CI | pnpm, Turborepo, GitHub Actions |
| Testes | Vitest, Jest (mobile), Supertest, Playwright |
| Alojamento | Render (web, API e Postgres) |

```
convocados/
├── apps/
│   ├── api/        API NestJS: REST, Socket.IO, IA, push
│   ├── web/        Web Next.js (convites, quem usa iPhone)
│   └── mobile/     App Expo (Android e iOS)
├── packages/
│   ├── shared/     tipos, schemas Zod e lógica partilhada (preços, desportos)
│   └── db/         entidades TypeORM
└── docker-compose.yml   PostgreSQL local
```

A web e a app nunca falam diretamente com a base de dados nem com a IA: passa tudo pela API, e as chaves ficam
no servidor.

## Correr localmente

Precisas de Node.js 22+, pnpm 12 e Docker.

```bash
pnpm install
cp .env.example .env                       # configuração da API (base de dados, portas)
cp apps/web/.env.example apps/web/.env.local
cp apps/mobile/.env.example apps/mobile/.env   # usa o IP do computador na rede local, não localhost
pnpm db:up                                 # PostgreSQL na porta 5435
pnpm dev                                   # API em :3001 e web em :3000 (as migrações correm ao arrancar)
```

Mobile (Expo Go ou uma development build), noutro terminal:

```bash
pnpm mobile
```

Opcional: `GROQ_API_KEY` no `.env` liga colar mensagem, criar por voz e o assistente; `RESEND_API_KEY` envia os emails de recuperação da
password (sem ela, o link aparece no log da API), e `pnpm --filter api venues:import` carrega os campos do
OpenStreetMap de uma zona.

## Testes

```bash
pnpm lint && pnpm typecheck
pnpm test             # testes unitários e de componentes
pnpm test:e2e         # testes de ponta a ponta da API (precisa de pnpm db:up)
pnpm test:browser     # Playwright: web + API + Postgres
```

## Estado

A web e a API estão online e em uso. A seguir: o APK Android nas GitHub Releases e algumas semanas de uso com um
grupo real.

Dados dos campos © [contribuidores do OpenStreetMap](https://www.openstreetmap.org/copyright).
