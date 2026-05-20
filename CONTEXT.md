# Lawrence Time Tracker

Agente desktop multiplataforma (Windows + macOS) para registro automático de horas faturáveis no mercado jurídico brasileiro. Produto independente da Lawrence AI, com backend próprio.

## Language

### Domínio de billing

**Matter**:
Unidade de trabalho faturável sob um Cliente. Segundo nível da hierarquia de billing.
_Avoid_: caso, processo, projeto, task

**Cliente**:
Pessoa ou empresa para quem a banca presta serviços. Primeiro nível da hierarquia de billing; agrupa um ou mais Matters.
_Avoid_: client, customer, conta

**Entry**:
Registro de tempo individual que o advogado revisa e submete para aprovação. Unidade que o advogado controla.
_Avoid_: registro, lançamento, time entry

**Submission (Timesheet Submission)**:
Pacote de Entries enviadas pelo advogado para aprovação do gestor em um período.
_Avoid_: timesheet, envio, submissão de horas

**Session**:
Bloco contíguo de trabalho derivado pelo Aggregation Job a partir de Events. Única fonte de verdade sobre tempo passado. Existe apenas no backend — o Agent não calcula Sessions localmente.
_Avoid_: sessão de trabalho, período

**Live Timer**:
Estado do contador ativo no momento presente, mantido exclusivamente no Agent (não sincronizado com backend). Representa o tempo decorrido desde o último Event capturado no Matter atual. Descartado quando o Agent sincroniza — substituído pelas Sessions do backend.
_Avoid_: timer local, contador, sessão ativa

**Event**:
Heartbeat granular capturado pelo agente a cada 30s. Alta cardinalidade; dado bruto que alimenta Sessions. Campos opcionais com defaults conservadores no backend — permite backward compatibility entre versões do Agent.
_Avoid_: heartbeat, tick, batimento

### Domínio de captura

**Idle**:
Período sem input do sistema (mouse/teclado) acima do threshold configurado (padrão: 5 min). Tempo idle é descontado das Sessions.
_Avoid_: inatividade, ausência, ociosidade

**windowTitle**:
Título da janela ativa capturado pelo agente. Dado pessoal sensível — criptografado at rest via AWS KMS antes de sair do Agent. Descriptografado exclusivamente em endpoints web com role verificada (Lawyer vendo o próprio detalhe; Manager com clique consciente). Nunca exposto em logs, telemetria ou pelo Aggregation Job.
_Avoid_: título da janela, window name

**windowTitleHash**:
SHA-256 do windowTitle normalizado (lowercase, sem extensão), calculado pelo Agent em plaintext antes de criptografar. Enviado junto com o Event criptografado. Usado pelo Aggregation Job para agrupar Events em Sessions sem precisar descriptografar. Não é dado sensível — não revela conteúdo, apenas identidade de agrupamento.
_Avoid_: hash do título, fingerprint

**Anti-cheating**:
Conjunto de heurísticas em camadas para detectar tempo registrado sem trabalho real. Não bloqueia o advogado — gera flags para revisão do gestor.
_Avoid_: detecção de fraude, validação de horas

**Inconsistency Flag**:
Sinal gerado server-side pelo job de agregação indicando padrão suspeito numa Session (ex: 6h sem idle). Exibido ao gestor como badge durante aprovação.
_Avoid_: alerta, aviso, flag de fraude

### Domínio de usuários e papéis

**Lawyer**:
Advogado usuário do agente. Vê e edita apenas as próprias Entries. Role padrão.
_Avoid_: advogado, usuário, attorney

**Manager**:
Sócio ou gestor da banca. Vê as próprias Entries + Entries submetidas dos membros da sua equipe. Pode aprovar, devolver e exportar.
_Avoid_: gestor, sócio, supervisor

**Firm Admin**:
Administrador da firma. Configura equipes, matters e políticas de anti-cheat. Sem acesso direto às Entries de timesheet.
_Avoid_: admin, administrador, org admin

**Team**:
Conjunto de Lawyers que reportam a um Manager. Escopo de visibilidade do Manager — não enxerga fora da própria Team.
_Avoid_: equipe, grupo, squad

### Domínio técnico

**Agent**:
Aplicativo Electron (desktop) com duas responsabilidades exclusivas: (1) capturar Events e sincronizar com o backend; (2) exibir o Live Timer ao vivo. Não agrega Sessions — é um capture device + live display.
_Avoid_: agente, desktop app, client app

**Agent Instance**:
Registro de uma instalação específica do Agent (uma por máquina). Permite que um usuário tenha o Agent em múltiplos dispositivos com sync coerente.
_Avoid_: instalação, device, instância

**Aggregation Job**:
Worker server-side que processa Events brutos e produz Sessions e Entries. Roda online (após batch de eventos) e periodicamente (a cada 5 min). Usa ActivityPolicy para gerar Inconsistency Flags.
_Avoid_: job, worker, processamento

**ActivityPolicy**:
Módulo compartilhado (Agent + Aggregation Job) que encapsula todas as regras de "tempo válido" de uma firma: idle threshold, camadas de anti-cheat ativas, configurações de densidade de input. Única fonte de verdade sobre o que conta como trabalho real. Vive em `shared/`; config carregada do backend.
_Avoid_: configurações de anti-cheat, regras de idle, política de firma

## Relationships

- Um **Cliente** agrupa um ou mais **Matters** (incluindo arquivados)
- Events com **Matter** arquivado são aceitos pelo backend e tratados como "Não categorizado" — nunca rejeitados
- Um **Matter** pertence a exatamente um **Cliente**
- Um **Event** pertence a um **User** e opcionalmente a um **Matter**
- Múltiplos **Events** contíguos do mesmo Matter + app → uma **Session** (gerada pelo Aggregation Job)
- Uma ou mais **Sessions** → uma **Entry** (padrão: 1 Session = 1 Entry; usuário pode mesclar/dividir)
- Múltiplas **Entries** → uma **Submission**
- Uma **Submission** pertence a um **Lawyer** e é revisada por um **Manager** da mesma **Team**
- Um **Manager** enxerga Submissions apenas dos **Lawyers** da sua **Team**
- Um **Firm Admin** gerencia **Teams** e políticas, mas não acessa **Entries** diretamente
- Um **User** pode ter múltiplas **Agent Instances** (um por dispositivo)

## Example dialogue

> **Dev:** "Quando o advogado edita uma Entry e muda o Matter, isso afeta a Session de origem?"
> **Domain expert:** "Não — a Session é imutável, é o registro bruto do agente. A Entry é a camada editável. O advogado pode reclassificar a Entry para outro Matter sem alterar o histórico de captura."

> **Dev:** "O Manager pode ver as Entries do outro Manager?"
> **Domain expert:** "Não. O escopo é estritamente intra-Team. O backend valida a cada request que o userId consultado pertence à Team do Manager autenticado."

> **Dev:** "Um Event sem Matter atribuído é descartado?"
> **Domain expert:** "Não — vai para 'Não categorizado'. Aparece no painel do Lawyer para classificar antes de submeter."

## Flagged ambiguities

- "timesheet" foi usado no PRD tanto para a Submission quanto para o painel web — resolvido: **Submission** é o pacote de dados; o painel é chamado de **painel de timesheets** apenas na UI, não no domínio.
- "matter" vs "caso" vs "processo" — resolvido: **Matter** é o termo canônico no código e domínio. "Caso" e "processo" são traduções aceitáveis apenas na UI voltada ao usuário final (pt-BR).
- "gestor" pode significar Manager (aprova horas) ou Firm Admin (configura firma) — resolvido: são roles distintas. **Manager** aprova; **Firm Admin** administra.

## Architectural decisions

- Backend independente do monorepo Lawrence AI (sem SSO compartilhado no MVP)
- Auth próprio: email/senha + JWT (sem provider externo)
- Infra: AWS EC2 + Docker, RDS Postgres, AWS KMS para windowTitle
- Agente: Electron + TypeScript + React, Windows 10+ e macOS 12+
- Auto-update: GitHub Releases via electron-updater (sem code signing no MVP)
- Hierarquia de matters: 2 níveis (Cliente → Matter), sem sub-matters
- Visibilidade do Manager: apenas após Submission (sem live tracking)
- Criação de matters: Lawyer e Firm Admin (Firm Admin pode travar criação por Lawyers)
- Exportação: CSV apenas (webhook fora do MVP)
- Integração Lawrence AI Word add-in: fora do MVP
- Anti-cheat: camadas 1, 2, 3 e 5 ativas; camada 4 (densidade de input) disponível como toggle OFF por padrão
- ActivityPolicy: módulo em `shared/` instanciado por Agent e Aggregation Job — única definição de "tempo válido"
- windowTitle criptografado pelo Agent antes de sair da máquina; Aggregation Job usa windowTitleHash para agrupar Events — nunca chama KMS
- Descriptografia de windowTitle: exclusiva em endpoints web com role verificada; data key em memória apenas durante o request
