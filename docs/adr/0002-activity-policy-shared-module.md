# ADR-0002: ActivityPolicy como módulo compartilhado entre Agent e Aggregation Job

## Status
Accepted

## Context
As regras de "tempo válido" (idle threshold, input em janela ativa, densidade de input) estavam sendo implementadas em dois lugares separados: no Agent (camadas 1–3) e no Aggregation Job (camada 5). Sem contrato formal entre eles, uma mudança de configuração por firma (ex: idle threshold = 3min) precisaria ser propagada e respeitada consistentemente nos dois processos — sem garantia de coerência.

## Decision
Criar `ActivityPolicy` em `shared/activity-policy.ts` como módulo compartilhado. Expõe duas operações:

- `isActiveEvent(event): boolean` — usado pelo Agent a cada 30s para decidir se o Event capturado conta como tempo ativo
- `detectInconsistencies(session): InconsistencyFlag[]` — usado pelo Aggregation Job para gerar flags post-facto

A instância de `ActivityPolicy` é construída a partir da config da firma, carregada do backend:
- Agent: baixa via `GET /org/activity-policy` no startup e a cada 30min; usa default policy enquanto offline
- Aggregation Job: lê do banco diretamente

Nenhum dos dois processos implementa lógica de anti-cheat fora deste módulo.

## Consequences
- **Positivo**: mudança no threshold de idle ou em qualquer camada de anti-cheat exige alteração em exatamente um arquivo (`activity-policy.ts`). Testável isoladamente — dado um Event e uma policy, `isActiveEvent` é função pura.
- **Positivo**: `detectInconsistencies` também é função pura (Session → flags) — testável sem infra.
- **Negativo**: Agent tem dependência de startup na config da firma. Mitigado pelo default policy (idle 5min, camadas 1–2 ativas, camadas 3–4 desligadas).
- **Implica**: backend precisa expor `GET /org/activity-policy` desde M1. Agent precisa tratar ausência de conectividade no startup graciosamente.
