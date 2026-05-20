# ADR-0001: Agent é capture device, não agregador de Sessions

## Status
Accepted

## Context
O Agent captura Events localmente (SQLite) e os sincroniza com o backend. O Aggregation Job no backend deriva Sessions a partir desses Events. Havia a tentação de o Agent também calcular Sessions localmente para exibir o histórico do dia sem depender de conectividade.

Dois calculadores independentes sobre os mesmos dados produzem divergências inevitáveis (diferenças de algoritmo, timing de sync, versões diferentes do Agent). O advogado veria números diferentes no tray e no painel web — destruindo a confiança no produto.

## Decision
O Agent tem duas responsabilidades exclusivas e não ultrapassa nenhuma das duas:

1. **Capturar Events** e sincronizar com o backend.
2. **Exibir o Live Timer** (segundos desde o último Event no Matter atual) — calculado localmente, sem sync.

O Agent **não calcula Sessions**. O histórico do dia exibido na janela principal do Agent é lido do backend via API (com cache read-only no SQLite local). Em modo offline, o Agent mostra apenas o Live Timer — sem histórico detalhado.

Sessions existem exclusivamente no backend, produzidas pelo Aggregation Job. Essa é a única fonte de verdade sobre tempo passado.

## Consequences
- **Positivo**: eliminação de dual representation; lógica de agregação concentrada em um único lugar (Aggregation Job); facilita testes — o Aggregation Job é testável isoladamente com Events como input e Sessions como output.
- **Negativo**: advogado 100% offline não vê histórico detalhado do dia no Agent — apenas o Live Timer. Aceitável porque o caso crítico offline ("audiência sem internet") requer apenas o timer, não o histórico.
- **Implica**: o Agent precisa de cache read-only das Sessions do backend no SQLite local para exibir o histórico quando há conectividade intermitente.
