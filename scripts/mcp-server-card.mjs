#!/usr/bin/env node
// Gera o server card estático para /.well-known/mcp/server-card.json do repositório lcmadeira.github.io.
// Uso: node scripts/mcp-server-card.mjs > ../lcmadeira.github.io/.well-known/mcp/server-card.json
// Junta ao formato final (SEP-2127, o mesmo que o worker serve em /mcp/server-card) os campos do formato
// anterior (SEP-1649) que o teste de agent readiness ainda lê; o schema final aceita membros extra.
import { PROTOCOL_VERSIONS, SERVER_INFO, TOOLS, serverCard } from "../worker/src/mcp.js";

const card = serverCard();
card.serverInfo = { name: SERVER_INFO.name, title: SERVER_INFO.title, version: SERVER_INFO.version };
card.transport = { type: "streamable-http", endpoint: card.remotes[0].url };
card.protocolVersion = PROTOCOL_VERSIONS[0];
card.capabilities = { tools: { listChanged: false } };
card.tools = TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description }));
card.authentication = { required: false };
process.stdout.write(`${JSON.stringify(card, null, 2)}\n`);
