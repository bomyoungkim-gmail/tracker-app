# ADR-0003: Aggregation Job usa windowTitleHash, nunca descriptografa windowTitle

## Status
Accepted

## Context
O Aggregation Job precisa agrupar Events em Sessions por documento (mesmo windowTitle + mesmo processName). O windowTitle é criptografado at rest via AWS KMS (dado pessoal sensível). Descriptografar no job implicaria: (a) 300k chamadas KMS/dia por 100 usuários; ou (b) data key em memória indefinidamente no processo do job — ambos inaceitáveis por custo e por superfície de ataque.

O pattern matching para sugestão automática de matter também dependeria do windowTitle descriptografado no servidor.

## Decision
O Agent calcula `windowTitleHash = SHA-256(normalize(windowTitle))` em plaintext, antes de criptografar o windowTitle. Ambos são enviados no Event:
- `windowTitle`: criptografado — armazenado, descriptografado apenas em endpoints web com role verificada
- `windowTitleHash`: plaintext — usado exclusivamente para agrupamento no Aggregation Job

O Aggregation Job agrupa Events por `userId + matterId + processName + windowTitleHash`. Armazena o `windowTitle` criptografado em `primaryDocument` da Session sem descriptografar.

Descriptografia de `windowTitle` ocorre exclusivamente em:
- `GET /entries/:id` (Lawyer vendo o próprio detalhe)
- `GET /manager/team/submissions/:userId` (Manager com clique consciente — proteção LGPD)

Pattern matching para sugestão automática de matter roda exclusivamente no Agent (plaintext local), coerente com o princípio "aprendizado leve local-only" do PRD.

## Consequences
- **Positivo**: Aggregation Job nunca chama KMS — sem custo de decrypt em lote, sem data key em memória no processo do job.
- **Positivo**: superfície de descriptografia fica concentrada em dois endpoints web com verificação de role explícita.
- **Negativo**: não é possível fazer busca textual server-side por windowTitle (ex: "encontre todos os eventos com 'NDA' no título"). Aceitável — essa funcionalidade não está no escopo do MVP.
- **Implica**: schema do `TimeTrackEvent` precisa de campo `windowTitleHash` (String, plaintext) além de `windowTitle` (String, criptografado).
