# Sobre o MVP — Lawrence Time Tracker

> Este documento resume o que foi implementado até agora, o que foi deliberadamente deixado para fora do MVP, e onde o plano de execução divergiu da demanda original (PRD + SoW).

---

## 1. O que é o produto

Agente desktop multiplataforma (Windows + macOS) para registro automático de horas faturáveis no mercado jurídico brasileiro. Observa a janela ativa do sistema, detecta atividade real do usuário, associa tempo a um **Matter** (unidade de trabalho faturável) e envia para o backend. Sobre essa base, painéis web permitem que o **Lawyer** revise e submeta entries e que o **Manager** aprove timesheets da equipe.

O produto é um SKU independente — não uma feature dentro do Lawrence AI. Tem backend e auth próprios.

---

## 2. Estado atual da implementação

### M0 — Foundation ✅ ~90%

| Item | Status |
|------|--------|
| Monorepo pnpm workspaces | ✅ |
| TypeScript path aliases (`@tracker/*`) | ✅ |
| ESLint + Prettier unificados | ✅ |
| `shared/` com tipos de domínio e `ActivityPolicy` | ✅ |
| Docker Compose (dev + test DBs) | ✅ |
| `.env.example` documentado | ✅ |
| GitHub Actions CI/CD (backend + web + desktop) | ✅ |
| AWS infra (RDS, EC2, KMS, IAM) | ❌ provisionamento manual pendente |

### M1 — Backend Core ✅ ~92%

**Implementado:**
- Schema Prisma completo: `Organization`, `User`, `Team`, `Client`, `Matter`, `TimeTrackEvent`, `TimeTrackSession`, `TimeTrackEntry`, `TimesheetSubmission`, `AgentInstance`, `AgentPolicy`, `AuditLog`
- Auth completa: register, login, refresh, logout, middleware `requireAuth` + `requireRole`
- CRUD completo de Clients e Matters (incluindo soft-archive, `recently-archived`, regra firm_admin 403)
- `POST /events/batch` com idempotência, validação Zod e normalização de campos
- `lib/kms.ts` com AES-256-GCM local como fallback de dev (`AWS_KMS_KEY_ID=dev`)
- Aggregation Job: agrupa Events contíguos por `userId+matterId+processName+windowTitleHash` → Sessions → Entries (DRAFT); desconta idle; gera Inconsistency Flags via `ActivityPolicy`
- Job periódico (cron 5min) + job online (dispara após batch)
- `jobs/retention.ts`: purge de Events > 90d, Entries aprovadas mantidas 5 anos
- Entries: GET por período, PUT, GET uncategorized, merge, split
- Submissions: POST, GET histórico, DELETE (reabrir)

**Pendente:**
- Envelope encryption KMS real (data key por usuário) — hoje usa AES-256-GCM local em dev
- Aggregation Job: enforcar em código que nunca chama KMS (constraint arquitetural)
- Agent envia `windowTitle` já criptografado — hoje o Agent envia em plaintext

### M2 — Agente Desktop ✅ ~98%

**Implementado:**
- Electron + React + electron-vite, main/renderer/preload separados com contextBridge
- `electron-builder.yml` configurado para Windows (NSIS) e macOS (DMG)
- Login (email + senha), tokens via `keytar`, rotação automática de token, logout completo
- Captura: `window.ts` (active-win 30s), `idle.ts` (powerMonitor), `power.ts` (lock/unlock/suspend/resume), `input.ts` (input na janela ativa — Camada 3)
- Montagem completa do `TimeTrackEvent` com `windowTitleHash` (SHA-256)
- SQLite local: tabelas `events`, `matters_cache`, `agent_policy`; sem sessions local (correto por design)
- Cache read-only das Sessions do backend no SQLite (atualizado a cada sync)
- `sync/uploader.ts`, `sync/matters-sync.ts`, `sync/policy-sync.ts` — retry exponencial, sync ao atingir 200 eventos, download de policy + matters a cada 30min
- Tray icon com estados 🟢/🟡/⚫, menu completo (pausar, trocar matter, abrir painel, configurações, sair), autostart
- Quick-switcher global `Ctrl+Shift+T` / `Cmd+Shift+T`
- Idle return popup com 3 opções; auto-aplica pausa após 10min ignorado
- Modo "incógnito" (`paused_by_user` sem captura de detalhes)
- Onboarding wizard (3 telas: whitelist, blacklist, matters iniciais) + tela LGPD bloqueante
- Permissão de Acessibilidade macOS com degradação graciosa (banner informativo)
- Aviso no tray quando matter ativo é arquivado
- Pop-up preventivo ao atingir 4h contínuas sem idle
- `updater/index.ts` — auto-update com notificação ao usuário
- Toggle "Capturar fora do horário comercial"
- Configurações: abas Apps (whitelist/blacklist), Privacidade, Notificações, Conta

**Pendente:**
- Evento `shutdown` no `capture/power.ts` (evento de desligamento ainda não capturado)

### M3 — Painel do Advogado ✅ ~98%

**Implementado:**
- React + TypeScript + Vite, React Router, auth JWT, API client tipado com tipos do `shared/`
- Vista Dia, Vista Semana, Vista Mês, Vista por Matter com navegação entre períodos
- Edição inline de entries (matter, descrição, isBillable), mesclar, dividir (modal com slider)
- Marcar dia inteiro como faturável/não-faturável
- Classificar "Não categorizado"
- Submeter período com confirmação, histórico de submissions, reabrir

**Pendente:**
- Design system (Tailwind + shadcn/ui) — UI funcional mas com estilos inline/CSS direto

### M4 — Painel do Gestor ✅ 100%

- Backend: GET team submissions, drilldown por lawyer, approve, reject com comentário, validação de escopo intra-Team
- Audit log SOC 2 ativo em todos os endpoints `manager/*`
- `/settings/teams`: listar equipes, criar, atribuir manager, adicionar/remover lawyers, toggle travar matters, toggle threshold mínimo de idle
- Web: KPIs da equipe, drilldown por lawyer com heatmap de atividade e badges de inconsistência
- Vista por matter (tempo total, lawyers envolvidos, breakdown de apps)
- Aprovação individual e em lote, devolução com comentário
- Títulos de janela ocultos por padrão (`BlurredText` em LawyerDrilldown, visível com clique consciente)

### M5 — Anti-cheat Avançado ✅ 100%

- `shared/activity-policy.ts`: `ActivityPolicy`, `isActiveEvent()`, `detectInconsistencies()`, `DEFAULT_ACTIVITY_POLICY`
- `GET /org/activity-policy`; Agent baixa policy no startup e a cada 30min via `sync/policy-sync.ts`
- Camada 3: `capture/input.ts` — `hadInputInActiveWindow` capturado; Agent chama `isActiveEvent()` por captura
- Camada 4: `inputDensityEnabled` toggle; Aggregation Job chama `detectInconsistencies()`
- Camada 5 (flags): `LONG_SESSION_NO_IDLE`, `EXCESSIVE_DAILY_HOURS`, `NO_DESCRIPTION`, `SUSPICIOUS_INPUT_PATTERN`
- Pop-up preventivo ao atingir 4h contínuas sem idle
- Sugestão automática de matter por `matchPatterns[]` (glob); aprendizado leve — 3 confirmações → auto-atribui (armazenado em `matter_confirmations` no SQLite)
- Notificação discreta de sugestão (banner azul no renderer)

### M6 — Features de GA ✅ ~98%

**Implementado:**
- CSV export: `GET /submissions/:id/export/csv` + botão na UI + `lib/csv.ts` (BOM para Excel)
- `electron-updater` com canais stable/beta, delta updates (`differentialPackage: true`), notificação ao usuário
- GitHub Actions: build Windows + macOS ao criar tag `v*` → upload para GitHub Release
- `/download` com detecção de SO e links para instaladores
- Tela LGPD bloqueante no agente (Aceito/Recuso)
- `/account/privacy`: `GET /account/data-export` (JSON) e `DELETE /account/data` (purge com confirmação dupla)
- `jobs/retention.ts`: Events > 90d purgados, Entries aprovadas mantidas 5 anos
- Toggle "Capturar fora do horário comercial" (no agente, default ON)

### M7 — Polimento + Beta ⚠️ ~55%

**Implementado:**
- Sentry no backend e no agente (ativo quando `SENTRY_DSN` definido)
- Rate limiting em todos os endpoints
- Helmet.js
- README, `docs/api.md` (endpoints completos), `docs/agent-faq.md` (instalação + troubleshooting + macOS), `docs/admin.md` (configurações de firma + anti-cheat)

**Pendente:**
- Benchmarks de CPU do agente (target: < 2% idle) e memória (target: < 200MB)
- Profiling do Aggregation Job com 300k eventos/dia simulados
- Telemetria opt-in (versão, plataforma, crash rate, latência de sync)
- Dashboard interno (instalações ativas, taxa de sync, distribuição de versões)
- TLS 1.3 via nginx reverse proxy no EC2
- Penetration test
- Vídeo de onboarding < 90s
- Deploy backend em EC2 + RDS
- Build e distribuição do agente para 5–10 usuários beta
- Coleta de feedback + sprint de fixes pós-beta

---

## 3. Divergências entre demanda inicial e MVP planejado

### 3.1 Decisões arquiteturais que divergem do PRD/SoW

| Tema | PRD / SoW | MVP planejado | Motivo |
|------|-----------|---------------|--------|
| **Autenticação** | OAuth SSO compartilhado com Lawrence AI | Email + senha + JWT próprio | Backend independente no MVP; SSO requer integração com monorepo Lawrence (fora de escopo) |
| **Integração Lawrence AI** | Endpoint `/api/timetrack/active-context` + Word add-in + standalone correlacionam documento ao time tracker | Fora do MVP | Dependência do monorepo Lawrence; prioridade do beta é o produto standalone |
| **Hospedagem dos painéis web** | Painéis dentro de `account.lawrence-ai.com` | Web app independente | Separação de deploy; integração no portal Lawrence é trabalho de integração futuro |
| **Code signing** | Obrigatório em ambas as plataformas (SoW 3.1) | Sem code signing no MVP | Custo e burocracia de certificados; distribução controlada para beta privado |
| **Importação de matters via CSV** | `POST /matters/import-csv` listada no PRD | Não implementada | Funcionalidade secundária; matters criados manualmente no MVP |

### 3.2 Features do PRD incluídas no MVP

| Feature PRD | Status no MVP |
|-------------|---------------|
| Agente Windows + macOS | ✅ implementado |
| Captura janela ativa, idle, power state | ✅ implementado |
| Anti-cheat heurístico (camadas 1–5) | ✅ implementado (camada 4 como toggle) |
| Atribuição manual de matters (tray + atalho global) | ✅ implementado |
| Sugestão automática por matchPatterns + aprendizado local | ✅ implementado |
| SQLite local, sync batch 5min / 200 eventos | ✅ implementado |
| Idle detection + popup retorno (3 opções) | ✅ implementado |
| Onboarding wizard (whitelist, blacklist, matters) | ✅ implementado |
| Tela LGPD bloqueante | ✅ implementado |
| Painel do Lawyer (Day/Week/Month/Matter views) | ✅ implementado |
| Editar, mesclar, dividir entries | ✅ implementado |
| Submission → aprovação → exportação CSV | ✅ implementado |
| Painel do Manager com badges de inconsistência | ✅ implementado |
| Auto-update via GitHub Releases | ✅ implementado (sem canais stable/beta) |
| Exportar + apagar dados (`/account/privacy`) | ✅ implementado |

### 3.3 Features do PRD fora do MVP (confirmadas como v2+)

Estas foram deliberadamente excluídas — registradas em CONTEXT.md como decisões arquiteturais:

- Integração Lawrence AI (Word add-in + `/api/timetrack/active-context`)
- SSO compartilhado com Lawrence
- Integração com sistemas de billing brasileiros (ADVBox, CPJ-3C, Kurier)
- Linux agent e mobile companion
- Code signing para distribuição pública
- Tracking de reuniões em calendário (Outlook/Google Calendar)
- Geração de invoice / faturamento direto
- Importação de matters via CSV

### 3.4 Features adicionadas no plano que não constavam no PRD original

| Feature | Origem |
|---------|--------|
| `windowTitleHash` para agrupamento sem KMS no Aggregation Job | Decisão arquitetural de privacidade |
| Backend independente com auth própria (não no monorepo Lawrence) | Decisão de produto para MVP isolado |
| `AgentPolicy` / `ActivityPolicy` como módulo shared (Agent + Aggregation Job) | Decisão arquitetural para garantir consistência de regras |
| Fallback AES-256-GCM local quando `AWS_KMS_KEY_ID=dev` | Necessidade de desenvolvimento local sem AWS |
| Cron job periódico do Aggregation Job (5min) | Especificação interna, não detalhada no PRD |

---

## 4. O que falta para o beta privado

Em ordem de prioridade:

1. **AWS infra**: provisionar EC2, RDS e KMS — pré-requisito para todo o restante em produção
2. **KMS real**: implementar envelope encryption (data key por usuário); fazer Agent criptografar `windowTitle` antes de enviar; restringir decrypt a endpoints web com role verificada; enforcar em código que Aggregation Job nunca chama KMS
3. **Deploy beta**: build dos instaladores com code signing provisório, distribuição para 5–10 usuários, TLS 1.3 via nginx no EC2
4. **Benchmarks de performance**: CPU < 2% idle, memória < 200MB, throughput do Aggregation Job com 300k eventos/dia
5. **Observabilidade**: telemetria opt-in (versão, crash rate, latência de sync) + dashboard interno
6. **Penetration test** + remediar findings críticos
7. **Vídeo de onboarding** < 90s

---

## 5. Racional do tech stack

### 5.1 Monorepo com pnpm workspaces

**Escolha:** pnpm workspaces com 4 pacotes (`shared`, `backend`, `web`, `desktop`).

**Por quê:** O benefício central é o pacote `shared/` — `ActivityPolicy`, tipos de domínio e o event-normalizer vivem em um único lugar e são consumidos tanto pelo Agent quanto pelo Aggregation Job no backend. Sem monorepo, essas regras precisariam ser duplicadas ou publicadas como pacote npm privado, criando risco de divergência (que é exatamente o que o CONTEXT.md quer evitar: "única fonte de verdade sobre o que conta como trabalho real").

pnpm foi preferido sobre npm/yarn por hoisting estrito (evita phantom dependencies comuns em Electron), instalações mais rápidas e melhor uso de disco via hard links.

**Alternativa descartada:** Turborepo — adiciona pipeline de build mas complexidade desnecessária para 4 pacotes sem CI/CD intensivo no estágio atual.

---

### 5.2 Desktop: Electron + TypeScript + React

**Escolha:** Electron 31 com electron-vite, TypeScript no main e renderer, React no renderer.

**Por quê:**

- **Cross-platform com paridade:** Windows 10+ e macOS 12+ a partir de um único codebase TypeScript. A alternativa nativa (Swift + C#) dobraria o esforço de manutenção para cada feature.
- **TypeScript end-to-end:** O mesmo `@tracker/shared` é importado pelo backend e pelo Agent. Se o schema de `TimeTrackEvent` muda, o compilador aponta todos os pontos de quebra nos dois contextos ao mesmo tempo.
- **APIs Electron necessárias:** `powerMonitor.getSystemIdleTime()` (idle detection), `globalShortcut` (quick-switcher), `Tray`, `autoLauncher`, `ipcMain/ipcRenderer` com contextBridge (segurança). Frameworks alternativos não expõem essas APIs nativamente.
- **electron-vite:** HMR no renderer e build do main em watch simultâneos. Sem ele, qualquer mudança no main exige rebuild e restart manual do Electron.

**Alternativa descartada:** Tauri (Rust + WebView). Mais leve em memória e binário menor, mas exigiria Rust para o processo main — onde vivem `active-win`, `better-sqlite3`, `keytar` e `powerMonitor`, todos bindings nativos Node.js sem equivalente Rust maduro. Custo de portabilidade inviável para o MVP.

---

### 5.3 Armazenamento local: better-sqlite3

**Escolha:** `better-sqlite3` no processo main do Electron.

**Por quê:** API **síncrona** — crítico no main process onde o capture loop roda. Com uma API async (como `sql.js` ou `sqlite3`), o uploader e o capture loop precisariam de coordenação explícita para evitar race conditions na tabela `events`. A API síncrona elimina essa classe de bug.

Performance: inserts de Events (heartbeats a cada 30s) são operações simples que SQLite maneja trivialmente em < 1ms. Sem overhead de rede ou processo separado.

**Alternativa descartada:** IndexedDB no renderer — exigiria IPC bridge para cada insert do capture pipeline (que roda no main), adicionando latência e complexidade de serialização sem benefício.

---

### 5.4 Segurança de credenciais: keytar

**Escolha:** `keytar` para armazenar access token + refresh token.

**Por quê:** Tokens ficam no Keychain (macOS) ou Credential Manager (Windows) — isolados do processo, protegidos pelo SO, não acessíveis a outros aplicativos sem elevação. Alternativas (localStorage, arquivo em disco, variável de ambiente) são trivialmente legíveis por qualquer processo do mesmo usuário.

---

### 5.5 Backend: Express + Prisma + PostgreSQL

**Escolha:** Node.js + Express 4, Prisma 5, PostgreSQL 16.

**Por quê:**

- **TypeScript end-to-end:** Mesma linguagem do Agent e da web. O Aggregation Job importa `ActivityPolicy` do `@tracker/shared` sem conversão de linguagem.
- **Prisma:** Migrations versionadas, schema como fonte de verdade, client type-safe gerado. Para o modelo relacional do produto (Cliente → Matter → Event → Session → Entry → Submission), o Prisma oferece o melhor balanço entre expressividade e segurança de tipos. O `prisma migrate dev` garante que o banco de testes e o banco de dev têm sempre o mesmo schema.
- **PostgreSQL:** O modelo de dados é fortemente relacional — hierarquia de 5 níveis com foreign keys, índices compostos e queries de agregação (sessões por usuário + período). PostgreSQL trata isso nativamente. A cardinalidade alta de `TimeTrackEvent` (um heartbeat a cada 30s por usuário ativo) é gerenciável com índices em `(userId, occurredAt)` — particionamento por mês pode ser adicionado em v2 sem mudança de schema.
- **Express:** Mínimo, sem magia. Para uma API REST com ~20 rotas, Fastify traria ganho marginal de throughput sem benefício real no estágio MVP.

**Alternativa descartada:** NestJS — estrutura opinativa que adicionaria boilerplate (decorators, modules, providers) desnecessário para o escopo. tRPC foi considerado para tipagem end-to-end, mas adicionaria acoplamento forte entre web e backend que dificulta versionar a API do Agent independentemente.

---

### 5.6 Criptografia: AWS KMS + fallback AES-256-GCM

**Escolha:** AWS KMS para produção, AES-256-GCM local quando `AWS_KMS_KEY_ID=dev`.

**Por quê:**

O `windowTitle` é dado pessoal sensível (revela nome de documento, cliente, contexto de trabalho). O PRD é explícito: nunca exposto em logs ou telemetria. AWS KMS oferece envelope encryption gerenciada — a data key fica em memória apenas durante o request, o ciphertext persiste, e o Aggregation Job **nunca chama KMS** porque usa apenas o `windowTitleHash` para agrupar Events.

O fallback AES-256-GCM local (controlado por `TRACKER_DEV_KEY` no `.env`) resolve o problema de desenvolvimento sem AWS: o código de criptografia é exercitado localmente, mas com uma chave efêmera de desenvolvimento. A distinção `AWS_KMS_KEY_ID=dev` torna o regime ativo explícito — impossível confundir dev com produção acidentalmente.

---

### 5.7 Auth: JWT access (15min) + refresh (30d) com rotação

**Escolha:** JWT stateless para access token, refresh token opaco em banco com rotação.

**Por quê:** O Agent pode rodar em múltiplos dispositivos do mesmo usuário (`AgentInstance`). JWT stateless permite que o backend valide requests de qualquer instância sem lookup de sessão. O refresh token em banco permite revogação — crítico quando o usuário faz logout ou a firma desativa uma conta. Rotação do refresh token (cada uso emite novo token + invalida o anterior) limita a janela de exposição de um token interceptado.

**Alternativa descartada:** Sessions server-side — stateful, mais difícil de escalar horizontalmente e requer sticky sessions ou store compartilhada (Redis) que adiciona infra no MVP.

---

### 5.8 Testes: vitest

**Escolha:** vitest em todos os 4 pacotes, pool `singleFork` no backend.

**Por quê:** vitest tem suporte nativo a ESM (todos os pacotes usam `"type": "module"`) sem transpilação adicional. A configuração `singleFork` no backend é deliberada: os testes de integração batem no banco real (`tracker_test`), e rodar em paralelo causaria conflitos de estado. Vitest é integrado ao mesmo ecossistema Vite usado no web e no desktop — sem configuração duplicada de transform.

**Alternativa descartada:** Jest — requer configuração de transform para ESM, mais lento no modo watch, e o ecossistema Vite não tem integração nativa.

---

### 5.9 Auto-update: electron-updater + GitHub Releases

**Escolha:** `electron-updater` com GitHub Releases como feed.

**Por quê:** Solução padrão do ecossistema Electron — documentada, mantida, com suporte a delta updates e canais (stable/beta). GitHub Releases é gratuito e integrado ao workflow de CI. Alternativas (Squirrel nativo, servidor de update próprio) adicionam infraestrutura sem benefício no escopo MVP.

---

## 6. Referências

- [CONTEXT.md](./CONTEXT.md) — glossário de domínio e decisões arquiteturais
- [PLAN.md](./docs/planejamento_inicial/PLAN.md) — checklist detalhado por milestone com status atual
- [README.md](./README.md) — setup, desenvolvimento e execução de testes
- [docs/planejamento_inicial/PRD_Time_Tracker.md](./docs/planejamento_inicial/PRD_Time_Tracker.md) — requisitos originais do produto
- [docs/planejamento_inicial/SoW_Time_Tracker_Lawrence_AI.md](./docs/planejamento_inicial/SoW_Time_Tracker_Lawrence_AI.md) — escopo de trabalho contratual
