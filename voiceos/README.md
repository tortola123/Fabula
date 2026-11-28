# Fabula for VoiceOS

This folder is a VoiceOS integration. It lets the VoiceOS agent draw on Fabula boards by voice.

## Install

**VoiceOS with "Apps → Custom → Create" (paste an MCP server URL):** with Fabula running, paste
`http://localhost:3000/api/mcp` and turn the Fabula app on. That endpoint is served by the Fabula app itself
(`app/api/mcp/route.ts`), so nothing else needs to run.

**Older VoiceOS with "Install from folder":**

1. Start the Fabula app: `npm run dev` (or `npm run build && npm start`) in the Fabula folder, then open http://localhost:3000.
2. In VoiceOS, go to **Settings → Agent Mode → Integrations → Install from folder**, and pick this `voiceos` folder.
3. Use your VoiceOS **Agent** shortcut and say: *"Fabula, let me tell you a story…"*, then tell it scene by scene.
   Fabula opens a storyboard (even from the Home page or a blank "New board") and draws each scene as you talk.
   Say "next" or move to a new place or time to start the next scene.

After you edit anything in this folder, click **Reload** on the integration in VoiceOS.

## Files

| File | What it is |
|---|---|
| `voiceos.integration.json` | The manifest: 15 tools, notch cards, "Fabula" speech hint, `FABULA_URL` setting |
| `server.mjs` | MCP server with no dependencies (only Node 18+). Forwards each tool call to the Fabula app and returns a notch card. |
| `instructions.json` | How the agent should pick board types and break speech into pieces |
| `verify.mjs` | Checks the manifest and runs a real MCP session like VoiceOS does: `node voiceos/verify.mjs` |

## Node path

`runtime.command` is `C:\Program Files\nodejs\node.exe`, the standard Node install on Windows.
VoiceOS starts the server without your terminal's PATH, so a full path is needed.
If Node is somewhere else, run `where node` (Windows) or `which node` (Mac, e.g. `/opt/homebrew/bin/node`)
and put that path in `voiceos.integration.json`. Then run `node voiceos/verify.mjs` to check it.

## Not working?

- **"The Fabula app isn't running"**: start it with `npm start`.
- **Tools don't show up**: open the integration in VoiceOS and click **Reload**, then run `node voiceos/verify.mjs`.
- **Every action asks for approval**: turn off **Asks first** for Fabula's actions on its VoiceOS detail page.
