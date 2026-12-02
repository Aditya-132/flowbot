// FlowBot MCP plugin entry point. Keep route mounts backward-compatible.
const mcp = require("./mcp");
const oauth = require("./oauth");
const sidekick = require("../../sidekick");

// Mount the Sidekick gateway on the existing Vercel backend and protect it
// with FlowBot's normal session authentication inside the router.
oauth.router.use("/api/sidekick", sidekick);

module.exports = { ...mcp, oauthRouter: oauth.router, authenticateAccessToken: oauth.authenticateAccessToken };
