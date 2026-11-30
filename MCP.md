# FlowBot MCP integration

FlowBot exposes a remote **Model Context Protocol (MCP)** endpoint so compatible AI clients can manage bots in a user's FlowBot account. The model provider's own subscription/inference is used by the AI client; FlowBot does not ask for an OpenAI, Anthropic, or Gemini API key for these MCP tools.

## What the MCP server can do

Endpoint: `https://YOUR-FLOWBOT-HOST/mcp`

Tools:
- `list_bots` — list bots owned by the authenticated account
- `get_bot` — retrieve the complete flowchart JSON
- `create_bot` — create a saved draft from nodes and edges
- `update_bot` — update a draft while preserving provider credentials and activation settings
- `simulate_bot` — test a message through the same deterministic engine, with an MCP-only conversation session
- `list_custom_blocks` — inspect saved Block Lab blocks

The MCP tools never return provider credentials. Creating or editing a draft does not activate it, send WhatsApp messages, or change provider settings.

## Create an MCP access token

1. Sign in to FlowBot in the browser.
2. Make an authenticated request to `POST /api/mcp/token` with the same bearer session token used by FlowBot's API:
   `Authorization: Bearer YOUR_FLOWBOT_SESSION_TOKEN`.
3. Copy the returned `fbm_...` token immediately. It is stored only as a SHA-256 hash and is not shown again.
4. Configure the AI client with the remote MCP URL `https://YOUR-FLOWBOT-HOST/mcp` and HTTP header `Authorization: Bearer YOUR_MCP_TOKEN`.

In the signed-in FlowBot browser, you can create the token from DevTools Console without copying your session token manually:

```js
fetch('/api/mcp/token', {
  method: 'POST',
  headers: { Authorization: `Bearer ${localStorage.getItem('flowbot_token')}` },
}).then(r => r.json()).then(console.log);
```

Example token request:

```bash
curl -X POST https://YOUR-FLOWBOT-HOST/api/mcp/token \
  -H "Authorization: Bearer YOUR_FLOWBOT_SESSION_TOKEN"
```

To revoke every MCP token for the account, call `DELETE /api/mcp/token` with the FlowBot session bearer token. Generate a new token to reconnect.

## Security and behavior

- Each MCP token is random, account-scoped, stored hashed, and revocable.
- Bot reads and writes are restricted to bots owned by the token's account.
- Provider access tokens and credentials are never included in MCP tool output.
- MCP-created bots are drafts and remain inactive until the owner activates them in FlowBot.
- Simulation uses a separate session namespace and does not send real WhatsApp messages.
- Keep the MCP token secret. Anyone who has it can use the FlowBot bot-management tools for that account.

## Compatibility

The endpoint uses the MCP Streamable HTTP transport. Add it as a remote MCP server in a client that supports Streamable HTTP and custom Authorization headers. Exact setup screens and availability depend on the AI client and account.
