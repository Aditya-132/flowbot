// FlowBot MCP plugin entry point. Keep route mounts backward-compatible.
const mcp = require("./mcp");
const oauth = require("./oauth");
module.exports = { ...mcp, oauthRouter: oauth.router, authenticateAccessToken: oauth.authenticateAccessToken };
