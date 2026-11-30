// FlowBot MCP plugin module entry point.
const mcp = require("./mcp");
const oauth = require("./oauth");
module.exports = { ...mcp, oauth };
