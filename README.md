# Fabula — say it messy, see it clearly

Explain anything out loud to **VoiceOS** — a movie, a business problem, a maths question, a plan — and Fabula draws the right board for it **live**, then flags what you missed.

| You explain… | Fabula builds… |
|---|---|
| A movie / story | 🎬 **Storyboard** — numbered panels, mood colours, characters |
| A business problem | 📉 **Problem map** — causes → problem → effects, plus fixes, with arrows |
| A maths question | ➗ **Step by step** — each step's working + highlighted answer |
| A process / plan | 🧭 **Process flow** — stages, owners, timing |

Every board has a **"What's missing"** panel: the agent flags skipped steps, missing causes, unclear motives and hidden assumptions.

> *Fabula* (narratology): the true underlying story, as opposed to the messy way it gets told.

---

## 1. Run the web app (2 min)

```bash
npm install
npm run build && npm start   # the real app: http://localhost:3000
# or, while coding:  npm run dev
```

Using the app: the home screen lists your saved boards (search, rename, duplicate, delete).
Inside a board: click any item to edit it in the right panel, drag items to reorder
(on a problem map, drag a sticky into another column to change its type), **＋ Add** to add by hand,
**⤓ PNG / ⤓ PDF** to export. Click "← Boards" (top left) to go home.
Backup demo buttons appear only at http://localhost:3000/?demo

Open http://localhost:3000 and put it on the big screen.

### AI pictures (storyboards + vision boards)

Create `.env.local` in this folder (it is git-ignored, never commit it):

```
GEMINI_API_KEY=your-key-from-aistudio.google.com
```

Image generation needs **billing enabled** on the Google AI Studio project (free keys get 0 image quota).
Without it, Fabula tries the free Pollinations service, which is rate-limited; if both fail, panels keep their emoji.
Optional: `GEMINI_IMAGE_MODEL` (default `gemini-3.1-flash-lite-image`), `GEMINI_PARALLEL` (pictures drawn at once, default 1).

Boards are saved to `data/boards.json` and pictures to `data/images/` (both git-ignored), so nothing is lost on restart.

## 2. Connect VoiceOS (1 min) — recommended

VoiceOS → **Settings → Agent Mode → Integrations → Install from folder** → pick the [`voiceos/`](voiceos/) folder.
Details, Node path and troubleshooting: [voiceos/README.md](voiceos/README.md). Check it with `node voiceos/verify.mjs`.

## 2b. Older way: custom MCP command

1. Sign up for VoiceOS with code **WESTERN**, install it, sign in.
2. VoiceOS → **Settings → Integrations → Custom Integrations → Add**
3. Name: `Fabula`
4. Launch command (use your real absolute path):

```
npx tsx /ABSOLUTE/PATH/TO/fabula/mcp/server.ts
```

   - Mac example: `npx tsx /Users/abhishek/fabula/mcp/server.ts`
   - Windows example: `npx tsx C:\Users\abhishek\fabula\mcp\server.ts`
   - If VoiceOS can't find `npx`, use the full path from `which npx` (Mac) / `where npx` (Windows).
   - **Most reliable on Mac** (VoiceOS doesn't get your Terminal's PATH, so plain `npx` fails with "env: node: No such file"):
     `/opt/homebrew/bin/node /ABSOLUTE/PATH/TO/fabula/node_modules/tsx/dist/cli.mjs /ABSOLUTE/PATH/TO/fabula/mcp/server.ts`
     (use the path from `which node`)
5. Keep `npm run dev` running. Talk to VoiceOS: *"Fabula, let me explain the plot of Inception…"*

Optional: if the web app runs on another port/host, set env `FABULA_URL=http://localhost:3000`.

### Test without VoiceOS

```bash
npm run test:mcp     # launches the MCP server like VoiceOS does and draws a board
```

## 3. Backup demos (if Wi-Fi / mic dies)

Open http://localhost:3000/?demo → right sidebar → **Demo deck**: 🎬 Story · 📉 Business · ➗ Math · 🧭 Process. They replay through the exact same actions the voice agent uses, so they animate identically.


## Deploy (Vercel)

The hosted version keeps boards **and pictures** in one Upstash Redis database, because Vercel doesn't keep
memory or files between requests. Locally nothing changes: boards stay in `data/`.

1. Import this GitHub repo in Vercel (framework: Next.js, no settings to change).
2. In the Vercel project: **Storage → Create → Upstash for Redis** (free tier) and connect it to the project.
   That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`).
3. Optional keys (Settings → Environment Variables): `GEMINI_API_KEY`, `GROQ_API_KEY`, `UNSPLASH_ACCESS_KEY`.
4. Redeploy. VoiceOS: Apps → Custom → Create → paste `https://<your-site>.vercel.app/api/mcp`.

The site is open: anyone with the link can see and change the boards.

---

## MCP tools (what VoiceOS can call)

| Tool | Does |
|---|---|
| `start_board(title, type, summary?)` | New board: `storyboard` / `map` / `steps` / `flow` / `vision` |
| `add_panel(title, caption, emoji?, characters?, mood?)` | Storyboard scene |
| `add_node(label, role, detail?)` | Map box: problem / cause / effect / fix / actor / idea |
| `connect(from, to, label?)` | Arrow between two boxes (matched by label) |
| `add_step(title, math?, explanation?)` | Worked-problem step |
| `set_answer(answer)` | Highlighted final answer |
| `add_stage(label, detail?, owner?)` | Process stage (auto-connected) |
| `flag_gap(text)` / `resolve_gap(ref)` | "What's missing" questions |
| `add_picture(caption, prompt?)` | AI-painted picture on a `vision` board |
| `redraw_picture(ref, prompt?)` | Repaint a panel or vision picture |
| `get_board()` | Board as text → "summarize this", "what am I missing?" |
| `set_summary`, `switch_board`, `remove_item` | Editing |

VoiceOS's own model turns your speech into these tool calls — no separate NLP pipeline needed.

## Architecture

```
You speak → VoiceOS (speech + reasoning) → Fabula MCP server (stdio)
          → POST /api/board (Next.js) → in-memory store → SSE /api/stream → live board in browser
```

---

## 2-minute pitch script

1. **Problem (20s):** "When you explain something complicated — a movie, a business problem, a maths question — it lives in your head as a mess. Whiteboards are slow, diagram tools need typing, and nobody tells you what you skipped."
2. **Demo 1 — Story (30s):** Explain a movie plot. Panels appear one by one.
3. **Demo 2 — Business (30s):** "Our café dies after 2 PM…" Causes, problem, effects and arrows draw themselves. The "What's missing" card lights up.
4. **Demo 3 — Maths (20s):** A word problem becomes worked steps and an answer.
5. **Close (20s):** "Same voice, four different kinds of thinking. Fabula picks the right picture and shows you the gaps. Students, founders, teachers, anyone who thinks out loud. *Say it messy. See it clearly.*"

**Tips:** Speak in short chunks and pause between ideas. Rehearse each demo 3× with VoiceOS before judging. Record a backup video.
