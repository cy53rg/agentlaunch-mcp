import { describe, expect, it } from "vitest";
import { createAgentLaunchMcpServer } from "../src/mcp/server.js";

describe("createAgentLaunchMcpServer", () => {
  it("creates an MCP server instance without throwing", () => {
    const server = createAgentLaunchMcpServer();
    expect(server).toBeDefined();
  });
});
