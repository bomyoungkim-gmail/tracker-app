# ADR-0005: Política de conflito para Matter arquivado durante captura offline

## Status
Accepted

## Context
O Agent captura Events offline e sincroniza em batch posteriormente. Um Firm Admin pode arquivar um Matter no backend enquanto o Lawyer está offline trabalhando naquele Matter. Sem política explícita, o backend poderia rejeitar o batch (perda de dados) ou persistir Events em Matter arquivado (estado inconsistente no painel).

## Decision
Dois mecanismos combinados garantem zero perda de dados e estado consistente:

**1. Backend nunca rejeita Events por causa do estado do Matter:**
O `event-normalizer.ts` verifica, antes de persistir, se o `matterId` do Event aponta para um Matter arquivado (`archivedAt IS NOT NULL`). Se sim, substitui por `null` — Event vai para "Não categorizado". O Lawyer classifica no painel antes de submeter. Nenhum Event é descartado.

**2. Agent invalida cache de Matter arquivado proativamente:**
O endpoint `GET /matters/recently-archived?since=` retorna Matters arquivados nas últimas 24h. Agent consulta esse endpoint no mesmo ciclo de sync de matters (a cada 30min). Matters arquivados são marcados como inválidos no `matters_cache` local. Se o Matter atualmente rastreado no Live Timer for arquivado, o Agent exibe aviso no tray e pausa o Live Timer até que o Lawyer selecione outro Matter.

## Consequences
- **Positivo**: zero perda de dados — invariante fundamental para um produto de billing.
- **Positivo**: Lawyer não perde horas trabalhadas; apenas precisa reclassificar no painel.
- **Negativo**: Events capturados na janela entre o arquivamento e o próximo sync (até 30min) vão para "Não categorizado". Aceitável — reclassificação leva segundos no painel.
- **Implica**: `event-normalizer.ts` precisa de acesso ao estado dos Matters (archived) — requer consulta ao banco por batch recebido (custo aceitável dado volume).
