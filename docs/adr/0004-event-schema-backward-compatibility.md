# ADR-0004: Event schema com campos opcionais e normalização server-side

## Status
Accepted

## Context
O Agent desktop pode rodar versões antigas por semanas (sem code signing, auto-update é sugestão não forçada). O endpoint `POST /events/batch` receberá payloads de múltiplas versões simultaneamente. Novos campos adicionados ao schema do Event (ex: `windowTitleHash`, `hadInputInActiveWindow`) não existem em versões antigas do Agent.

## Decision
Dois mecanismos combinados:

**1. `agentVersion` no batch payload (não por evento):**
```json
{ "agentVersion": "1.2.0", "events": [...] }
```
Backend loga a versão por batch. Permite rastrear distribuição de versões e aplicar transformações específicas se necessário.

**2. Todos os campos do Event são opcionais no schema Zod, exceto os identificadores mínimos (`idempotencyKey`, `occurredAt`, `userId`).**

Um módulo `lib/event-normalizer.ts` no backend aplica defaults conservadores antes de persistir:
- `windowTitleHash`: `null` se ausente — Aggregation Job agrupa apenas por `processName` (menos granular, mas não errado)
- `hadInputInActiveWindow`: fallback para `hadInput` (input do sistema como proxy conservador)
- `activityPolicyVersion`: `"default"` se ausente

O Aggregation Job lê apenas campos já normalizados — nunca lida com ausência de campo.

## Consequences
- **Positivo**: Agent pode ser atualizado gradualmente sem quebrar o backend. Nenhum "flag day" obrigatório.
- **Positivo**: Aggregation Job é simples — recebe campos normalizados, sem lógica de versão.
- **Negativo**: Events de versões antigas são menos precisos (sem `windowTitleHash` → agrupamento por `processName` apenas). Aceitável durante janelas de transição.
- **Implica**: `event-normalizer.ts` é o único lugar onde lógica de backward compatibility vive. Novos campos do Event devem sempre ter default conservador documentado nesse módulo.
