# FlowBot AI Copilot foundation

This branch adds a deterministic workflow-intelligence layer for the builder and MCP.

## Added

- `backend/workflow-intelligence.js`: graph diagnostics for duplicate IDs, missing blocks, invalid Welcome usage, duplicate/invalid output ports, unreachable blocks, unwired branches, dead ends, embedded AI keys, and non-HTTPS HTTP Request URLs.
- Read-only optimization suggestions. The analyzer deliberately does not rewrite or save a user's flow.
- Structural test generation that enumerates reachable paths and identifies loops/dead ends without invoking WhatsApp, HTTP, email, or AI side effects.
- Authenticated MCP tools: `validate_bot`, `optimize_bot`, `generate_workflow_tests`, and `get_block_catalog`.
- Authenticated REST endpoints:
  - `POST /api/flows/:id/validate`
  - `POST /api/flows/:id/optimize`
  - `POST /api/flows/:id/tests`
  Each endpoint accepts optional draft `{nodes, edges}`; if omitted, it analyzes the saved bot.
- Node test coverage in `backend/test/workflow-intelligence.test.js`.

## Existing capabilities reused

- AI Builder already accepts `currentFlow` and returns a complete replacement draft, so chat-based editing can build on that API.
- The AI Builder returns a draft; saving remains a separate explicit action.
- FlowBot's live engine remains deterministic and is not modified by this feature.

## Safety and remaining UI integration

The diagnostics and generated path list are read-only. They are not proof that every user interaction works end-to-end; use the existing simulator and provider test environment for that. The frontend still needs a Copilot panel to surface Plan/Preview, Debug, Test, Optimize, and Version History controls. Version-history persistence/restore and automatic canvas layout integration are not implemented by this backend foundation yet.


## Frontend Copilot controls

- AI Builder results are staged as a draft in the Copilot panel. Users must explicitly apply the draft before it replaces the canvas; saving remains a separate action.
- Copilot panel includes local structural debugging, output-port path checks, optimization suggestions, and canvas auto-layout.
- Version checkpoints can be created and restored in the current browser session. They are not persisted to the database and do not survive clearing/restarting the session.
- Auto-layout groups reachable nodes into left-to-right depth columns and keeps edges/port indices unchanged. Manual dragging and connection editing remain available.
