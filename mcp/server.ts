// Fabula MCP server — lets VoiceOS draw boards by voice.
// VoiceOS launch command:  npx tsx /ABSOLUTE/PATH/TO/fabula/mcp/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE = process.env.FABULA_URL ?? "http://localhost:3000";

async function call(action: string, args: Record<string, unknown> = {}) {
  const res = await fetch(`${BASE}/api/board`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const json = (await res.json()) as { ok: boolean; result?: unknown; error?: string };
  if (!json.ok) throw new Error(json.error ?? "Fabula error");
  return json.result;
}

async function describe() {
  const res = await fetch(`${BASE}/api/board?format=text`);
  return res.text();
}

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const fail = (e: unknown) => ({ content: [{ type: "text" as const, text: `Fabula error: ${(e as Error).message}. Is the Fabula web app running on ${BASE}?` }], isError: true });

const server = new McpServer(
  { name: "fabula", version: "1.0.0" },
  {
    instructions:
      "Fabula turns what the user explains out loud into a live visual board in their browser. " +
      "When the user starts explaining something, FIRST call start_board and pick the type that fits: " +
      "'storyboard' for movies, books, stories, events in order; 'map' for business or life problems (causes, effects, fixes); " +
      "'steps' for maths, physics, coding or any worked problem; 'flow' for processes, plans, launches, workflows; 'vision' for goals, dreams, moods, a story told as pictures, or when the user asks for a vision board. " +
      "Then, as they keep talking, break what they say into small pieces and add them one tool call at a time " +
      "(add_panel, add_node + connect, add_step + set_answer, add_stage, add_picture). Keep labels short (2-6 words). " +
      "Storyboard panels and vision pictures get a photo from the internet automatically; pass 2-4 concrete search words (picture/search) for good matches, and use redraw_picture if the user wants a different picture. " +
      "Whenever something important is missing, unclear, contradictory, or assumed, call flag_gap with a short question. " +
      "Use get_board to answer questions like 'summarize this' or 'what am I missing'.",
  }
);

server.registerTool(
  "start_board",
  {
    title: "Start a new board",
    description:
      "Start a fresh visual board. Choose type: storyboard (movie/story/sequence of events, each scene gets an AI picture), map (business or real-life problem with causes/effects/fixes), steps (maths or worked problem), flow (process, plan, workflow), vision (vision board: a collage of AI pictures for goals, dreams, moods or a story).",
    inputSchema: {
      title: z.string().describe("Short title, e.g. 'Inception in 6 frames' or 'Why our café loses customers'"),
      type: z.enum(["storyboard", "map", "steps", "flow", "vision"]),
      summary: z.string().optional().describe("One-sentence summary of what the user is explaining"),
    },
  },
  async (args) => {
    try {
      await call("start_board", args);
      return text(`Started ${args.type} board "${args.title}". Now add pieces as the user explains.`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "add_panel",
  {
    title: "Add storyboard panel",
    description: "Add the next scene/moment to a storyboard, in story order.",
    inputSchema: {
      title: z.string().describe("2-5 word scene title"),
      caption: z.string().describe("One sentence describing what happens"),
      emoji: z.string().optional().describe("One emoji that visualizes the scene"),
      characters: z.array(z.string()).optional(),
      mood: z.enum(["calm", "tense", "happy", "sad", "dark", "epic"]).optional(),
      picture: z.string().optional().describe("2-4 concrete words to search a photo for this scene, e.g. 'balcony night moon'"),
    },
  },
  async (args) => {
    try {
      await call("add_panel", args);
      return text(`Panel "${args.title}" added.`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "add_picture",
  {
    title: "Add a picture to the vision board",
    description:
      "Add one picture (found on the internet) to a vision board. Use one picture per goal, dream, feeling or story moment the user describes.",
    inputSchema: {
      caption: z.string().describe("2-6 word handwritten caption, e.g. 'Run the Toronto marathon'"),
      search: z.string().optional().describe("2-4 concrete words to search a photo, e.g. 'marathon runners city'. Leave out to search the caption."),
    },
  },
  async (args) => {
    try {
      await call("add_tile", args);
      return text(`Finding a picture for "${args.caption}"; it will appear on the board in a few seconds.`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "redraw_picture",
  {
    title: "Change a picture",
    description: "Swap the picture on a storyboard panel or vision board picture for a different one, optionally with new search words.",
    inputSchema: {
      ref: z.string().describe("Title or caption of the panel/picture to change"),
      search: z.string().optional().describe("New 2-4 search words; leave out to get a different picture for the same idea"),
    },
  },
  async (args) => {
    try {
      await call("redraw", args);
      return text(`Finding a new picture for "${args.ref}".`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "add_node",
  {
    title: "Add idea to problem map",
    description: "Add a box to a problem map. role: problem (the core problem), cause, effect, fix (possible solution), actor (person/group), idea.",
    inputSchema: {
      label: z.string().describe("2-6 word label"),
      role: z.enum(["problem", "cause", "effect", "fix", "actor", "idea"]),
      detail: z.string().optional().describe("Optional short supporting detail, numbers, evidence"),
    },
  },
  async (args) => {
    try {
      await call("add_node", args);
      return text(`Added ${args.role}: "${args.label}".`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "connect",
  {
    title: "Draw an arrow",
    description: "Draw an arrow between two things already on the board (match by their labels), e.g. a cause leading to the problem.",
    inputSchema: {
      from: z.string().describe("Label of the starting box"),
      to: z.string().describe("Label of the ending box"),
      label: z.string().optional().describe("Optional 1-3 word arrow label, e.g. 'causes', 'blocks'"),
    },
  },
  async (args) => {
    try {
      await call("connect", args);
      return text(`Connected "${args.from}" → "${args.to}".`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "add_step",
  {
    title: "Add a solution step",
    description: "Add the next step of a worked problem (maths, physics, logic). Put equations in `math`.",
    inputSchema: {
      title: z.string().describe("What this step does, e.g. 'Combine the speeds'"),
      math: z.string().optional().describe("Equation or working for this step, e.g. 't = 300 ÷ 150'"),
      explanation: z.string().optional().describe("One plain-language sentence explaining why"),
    },
  },
  async (args) => {
    try {
      await call("add_step", args);
      return text(`Step "${args.title}" added.`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "set_answer",
  {
    title: "Show the final answer",
    description: "Show the final answer of a worked problem in a highlighted box.",
    inputSchema: { answer: z.string() },
  },
  async ({ answer }) => {
    try {
      await call("set_answer", { answer });
      return text(`Answer shown: ${answer}`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "add_stage",
  {
    title: "Add a process stage",
    description: "Add the next stage of a process/plan flow. Stages are automatically connected in order.",
    inputSchema: {
      label: z.string().describe("2-5 word stage name"),
      detail: z.string().optional().describe("Timing or detail, e.g. 'Week 2'"),
      owner: z.string().optional().describe("Who is responsible"),
    },
  },
  async (args) => {
    try {
      await call("add_stage", args);
      return text(`Stage "${args.label}" added.`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "flag_gap",
  {
    title: "Flag something missing",
    description:
      "Flag a gap in the user's explanation: a missing cause, skipped maths step, unclear motive, contradiction, or hidden assumption. Phrase it as a short question.",
    inputSchema: { text: z.string().describe("Short question, e.g. 'Why does the Friar's letter never arrive?'") },
  },
  async ({ text: t }) => {
    try {
      await call("flag_gap", { text: t });
      return text(`Gap flagged: ${t}`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "resolve_gap",
  {
    title: "Resolve a gap",
    description: "Mark a previously flagged gap as answered once the user explains it.",
    inputSchema: { ref: z.string().describe("Words from the gap's text") },
  },
  async ({ ref }) => {
    try {
      await call("resolve_gap", { ref });
      return text(`Gap resolved.`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "get_board",
  {
    title: "Read the current board",
    description: "Read everything on the current board as text. Use it to summarize, answer questions about the board, or find what's missing.",
    inputSchema: {},
  },
  async () => {
    try {
      return text(await describe());
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "set_summary",
  {
    title: "Update board summary",
    description: "Write or rewrite the one-to-two sentence summary shown under the board title.",
    inputSchema: { summary: z.string() },
  },
  async ({ summary }) => {
    try {
      await call("set_summary", { summary });
      return text("Summary updated.");
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "switch_board",
  {
    title: "Switch board",
    description: "Go back to an earlier board by (part of) its title.",
    inputSchema: { ref: z.string() },
  },
  async ({ ref }) => {
    try {
      await call("switch_board", { ref });
      return text(`Switched to "${ref}".`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.registerTool(
  "remove_item",
  {
    title: "Remove something",
    description: "Remove a panel, box, step or stage from the board by its label. Use 'undo' semantics if the user says 'remove the last one' by passing the last label.",
    inputSchema: { ref: z.string().describe("Label (or part of it) of the thing to remove") },
  },
  async ({ ref }) => {
    try {
      await call("remove_item", { ref });
      return text(`Removed "${ref}".`);
    } catch (e) {
      return fail(e);
    }
  }
);

server.connect(new StdioServerTransport()).catch((e) => {
  console.error("Fabula MCP failed to start:", e);
  process.exit(1);
});
