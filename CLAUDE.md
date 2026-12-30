# Painel «Portugal hoje»

## Dados corretos e atuais (requisito do dono do projeto)

Todos os cards, os atuais e os novos, mostram dados corretos e o mais atualizados possível. Um card novo, ou um valor novo num card, só entra com:

1. **Fonte oficial**, com ligação no card. Sem fonte confirmada, o valor mostra-se com um aviso que o diz.
2. **Data da observação** (a da fonte, não a da gravação), passada em `observedAt` no `lsSet`.
3. **Limite de idade** conforme a cadência da fonte (`DATA_SOURCE_CONTRACTS` em `src/config.js`, ou regra em `scripts/lib/data-freshness.mjs`).
4. **Aviso visível quando está antigo ou não se confirma.** O valor continua à vista, com a data; nunca passa por atual.
5. **Registo** em `scripts/lib/card-sources.mjs`, entrada na lista das definições (`DEFAULT_CONFIG`) e, se for um valor escrito no código, linha em `docs/verificador.md`.

Preferir uma fonte em direto ou um `data/*.json` atualizado por workflow a um valor escrito à mão. `npm test` falha se um card não cumprir os pontos 3 e 5. A lista `PENDENTE` só pode encolher.
