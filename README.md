# Claude usage

Private dashboard of Claude Code usage, at https://usage.danielhatakeyama.com

- `collector/collect.mjs` reads Claude Code's logs on this computer (and over SSH on any in `~/.config/claude-usage/config.json`) and uploads
  token counts, model, project name, session id and tool names. Never prompts, answers or file contents. Safe to run as often as you like.
- `src/index.js` stores them in Cloudflare D1 (database `usage`), one row per answer. Claude Code deletes its logs after about a month; these stay.
- `public/` is the page. **Prices are in `public/prices.js`**: add new models there. Changing a price also changes past costs.
- **The layout is data, not code.** `public/layout.js` lists every card kind and setting and checks all changes. Customize, the agent and the page
  all use it. Each change is saved as a new version in the table `layouts`, so anything can be undone.
- `src/agent.js` is the assistant on the page: a Cloudflare Workers AI model (`AGENT_MODEL` in `wrangler.jsonc`) that may only suggest layout
  changes and ask the page for numbers. It cannot change code, usage records or anything else on the site. It sees the layout, the chat, and
  project, model and tool names with totals.
- To add a kind of card: a label and its settings in `layout.js`, then a function in `DRAW` in `public/app.js`. The form and agent pick it up.
- The upload key is `~/.config/claude-usage/key.json` (Cloudflare Access service token "Usage uploader"). It can only add usage.

      node collector/collect.mjs --dry                  # show what would be sent
      nix run nixpkgs#wrangler -- deploy                # put changes live by hand; a push to main does this and the migrations

## Automatic uploads

The Raspberry Pi (`archpi`) runs `claude-usage.timer`, a systemd user timer, every 10 minutes. It connects to this laptop over Tailscale with
a key that can only start `pi/on-laptop.sh`, which runs the collector and then `~/code/life/laptop/daily.mjs` (see `~/.ssh/authorized_keys`), which also picks up the Pi's own logs.
The timer files are copied in `pi/`. If the laptop is off, the next run catches up. If this folder moves, update the path in `authorized_keys`.

    ssh archpi journalctl --user -u claude-usage -n 20      # recent runs
    ssh archpi systemctl --user disable --now claude-usage.timer      # stop it
