# Lawrence Time Tracker

Agente desktop multiplataforma (Windows + macOS) para registro automático de horas faturáveis no mercado jurídico brasileiro. Produto independente da Lawrence AI, com backend e auth próprios.

## Visão geral

| Pacote | Tecnologia | Descrição |
|--------|------------|-----------|
| `shared/` | TypeScript | `ActivityPolicy`, tipos de domínio e event-normalizer — compartilhado entre Agent e backend |
| `backend/` | Express · Prisma · PostgreSQL | API REST — auth, eventos, sessões, timesheets, agregação, KMS |
| `web/` | React · Vite | Painel do Lawyer (Day/Week/Month/Matter views), Manager e Firm Admin |
| `desktop/` | Electron · React | Agent — captura de Events, Live Timer, sync, onboarding |

## Pré-requisitos

- [Node.js](https://nodejs.org) 20+
- [pnpm](https://pnpm.io) 9+
- [Docker](https://www.docker.com) (para PostgreSQL local)

## Setup inicial

```bash
# 1. Instalar dependências
pnpm install

# 2. Configurar variáveis de ambiente
cp backend/.env.example backend/.env
# edite backend/.env se necessário — valores padrão funcionam para dev local

# 3. Subir bancos de dados
docker compose -f docker/docker-compose.yml up -d

# 4. Aplicar migrations
cd backend && pnpm db:migrate && cd ..
```

Os dois containers que sobem:
- `postgres` — banco de desenvolvimento na porta **5432**
- `postgres_test` — banco de testes isolado na porta **5433**

## Desenvolvimento

### Tudo de uma vez (recomendado)

```bash
bash start-dev.sh
```

Inicia backend (porta 3000), web (porta 5173) e Electron em paralelo com auto-restart em crash. Logs em `/tmp/tracker-backend.log`, `/tmp/tracker-web.log` e `/tmp/tracker-electron.log`. Ctrl+C encerra tudo.

> Requer Docker rodando e migrations aplicadas antes de executar.

### Individualmente

```bash
# backend — porta 3000
cd backend && pnpm dev

# web — porta 5173
cd web && pnpm dev

# desktop — Electron com HMR no renderer (porta 5174)
cd desktop && pnpm dev
```

## Build

```bash
# backend
cd backend && pnpm build

# web
cd web && pnpm build

# desktop (gera instaladores em desktop/dist/)
cd desktop && pnpm build
```

## Banco de dados

```bash
# criar/aplicar migration em dev
cd backend && pnpm db:migrate

# gerar Prisma Client após alterar schema
cd backend && pnpm db:generate

# abrir Prisma Studio (UI do banco)
cd backend && pnpm db:studio
```

## Qualidade de código

```bash
# lint (ESLint em todos os pacotes)
pnpm lint

# formatar (Prettier)
pnpm format

# checar formatação sem modificar
pnpm format:check

# typecheck em todos os pacotes
pnpm typecheck
```

## Testes

### Pré-condição

O banco de testes (`postgres_test` na porta 5433) precisa estar rodando:

```bash
docker compose -f docker/docker-compose.yml up -d postgres_test
```

### Rodar todos os testes (monorepo)

```bash
pnpm test
```

Executa `vitest run` em todos os pacotes (`shared`, `backend`, `web`, `desktop`).

### Rodar por pacote

```bash
cd backend && pnpm test    # integração com banco real (singleFork)
cd shared  && pnpm test    # ActivityPolicy, event-normalizer
cd web     && pnpm test    # lib/api, lib/period, lib/time-format
cd desktop && pnpm test    # db, event-builder, uploader
```

### Modo watch

```bash
cd backend && pnpm test:watch
```

### Observações sobre os testes do backend

- Os testes batem no banco `tracker_test` (porta 5433) — nunca no banco de dev.
- `backend/src/test/setup.ts` aponta `DATABASE_URL` automaticamente para `DATABASE_URL_TEST`.
- Pool `singleFork` — testes rodam em série para evitar conflitos de estado no banco compartilhado.
- Para resetar o banco entre suites use `resetDatabase()` do setup (executa `prisma migrate reset --force`).

## Estrutura do projeto

```
tracker-app/
├── backend/src/
│   ├── routes/        # auth, clients, matters, events, entries, submissions, manager, org, teams, account, agent
│   ├── jobs/          # aggregation.ts (Sessions → Entries + Inconsistency Flags), retention.ts
│   ├── middleware/     # require-auth, require-role, audit-log
│   └── lib/           # kms.ts (AES-256-GCM local / AWS KMS), prisma.ts, tokens.ts, env.ts
├── desktop/src/
│   ├── capture/       # window.ts, idle.ts, power.ts, input.ts, event-builder.ts
│   ├── storage/       # db.ts (better-sqlite3: events, matters_cache, agent_policy)
│   ├── sync/          # uploader.ts, matters-sync.ts, policy-sync.ts
│   ├── updater/       # electron-updater (GitHub Releases)
│   ├── main/          # index.ts (IPC, tray, capture bootstrap), auth-store.ts (keytar), tray.ts
│   ├── preload/       # contextBridge
│   └── renderer/      # App.tsx (Live Timer, Matter picker, entry list)
├── web/src/
│   ├── pages/
│   │   ├── timetrack/ # DayView, WeekView, MonthView, MatterView
│   │   ├── submissions/  # SubmissionsPage (submit, history, reopen, CSV export)
│   │   ├── manager/   # ManagerPanel (approve, reject, inconsistency badges)
│   │   ├── settings/  # OrgSettingsPage, TeamsPage (firm_admin)
│   │   ├── account/   # PrivacyPage (exportar/apagar dados — LGPD)
│   │   └── DownloadPage.tsx
│   ├── components/    # EntryRow, MatterPicker, Shell, SplitModal
│   └── lib/           # api.ts, auth.ts, csv.ts, period.ts, time-format.ts
└── shared/src/
    ├── models.ts          # interfaces de domínio
    ├── api.ts             # tipos de request/response
    ├── activity-policy.ts # ActivityPolicy — isActiveEvent(), detectInconsistencies()
    └── event-normalizer.ts
```

## Variáveis de ambiente

Veja `backend/.env.example` para a lista completa com descrições. Variáveis relevantes para dev local:

| Variável | Padrão dev | Descrição |
|----------|------------|-----------|
| `DATABASE_URL` | `postgresql://tracker:tracker@localhost:5432/tracker_dev` | Banco principal |
| `DATABASE_URL_TEST` | `postgresql://tracker:tracker@localhost:5433/tracker_test` | Banco de testes (vitest) |
| `JWT_ACCESS_SECRET` | qualquer string | Assina access tokens (15min) |
| `JWT_REFRESH_SECRET` | qualquer string | Assina refresh tokens (30d) |
| `AWS_KMS_KEY_ID` | `dev` | `dev` = AES-256-GCM local; produção = ARN KMS |
| `TRACKER_DEV_KEY` | `000...` (64 hex) | Chave AES local quando `AWS_KMS_KEY_ID=dev` |
| `CORS_ORIGIN` | `http://localhost:5173` | Origem permitida pelo backend |
| `SENTRY_DSN` | _(vazio)_ | Ativo apenas quando definido |

## Referências

- [CONTEXT.md](./CONTEXT.md) — glossário de domínio e decisões arquiteturais
- [PLAN.md](./PLAN.md) — checklist detalhado por milestone com status atual
- [Sobre MVP.md](./Sobre%20MVP.md) — o que foi implementado, comparação com PRD/SoW e racional do tech stack
