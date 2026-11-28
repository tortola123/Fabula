// Simulates VoiceOS: launches the MCP server, lists tools, and draws a small board.
// Run with the web app already running:  npm run test:mcp
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "path";

async function main() {
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["tsx", path.join(__dirname, "server.ts")],
  });
  const client = new Client({ name: "fabula-smoke", version: "1.0.0" });
  await client.connect(transport);

  const { tools } = await client.listTools();
  console.log("Tools:", tools.map((t) => t.name).join(", "));

  const run = async (name: string, args: Record<string, unknown>) => {
    const r: any = await client.callTool({ name, arguments: args });
    console.log(`${name} →`, r.content?.[0]?.text);
  };

  await run("start_board", { title: "Smoke test: pizza shop", type: "map", summary: "Testing Fabula via MCP." });
  await run("add_node", { label: "Late deliveries", role: "problem" });
  await run("add_node", { label: "Only one driver", role: "cause" });
  await run("connect", { from: "Only one driver", to: "Late deliveries", label: "causes" });
  await run("flag_gap", { text: "How late is 'late'?" });
  await run("get_board", {});

  await client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
