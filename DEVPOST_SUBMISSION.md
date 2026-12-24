# Devpost Submission Package — Open Agentic Web Challenge ($10,000 Cash + $2,750 Otari Credits)

- **Deadline:** January 11, 2027 (16:00 UTC)
- **Devpost Link:** https://cognizant-agenticweb.devpost.com/
- **Live URL:** https://lvchenjia.me/agenticweb-lab/
- **Source Repo (MIT):** https://github.com/lvchenjia/agenticweb-lab
- **Project Name:** **agenticweb-lab**
- **Tagline:** DevTools and CI conformance auditor for the Open Agentic Web (MVP Profile 0.3) — zero backend, Swiss editorial workbench, 2-agent browser runtime, and zero-dependency CLI.

---

## Copy-Paste Description for Devpost

### Inspiration
As teams publish Open Agentic Websites, everyone hits the same sharp edges: unexpanded `${VAR}` substitutions, `sly_data: "*"` treated as a literal key by Neuro-SAN, `publisher_funded: true` pointing at keyed providers, `front_man` ordering mismatches against the reference runtime, missing CORS headers on `.network.json`, and accidental secret leaks. Just like the web needed DevTools and Lighthouse, the Open Agentic Web needs honest, high-density conformance tooling.

### What It Does
**agenticweb-lab** is both a **developer workbench / CLI** and a **live, spec-compliant 2-agent Open Agentic Website** (100% static, BYOK, MIT-licensed):
1. **Conforming Inspector (`S1–R1` static checks + `P1–P6` readiness):** Fetches any CORS-enabled Open Agentic Website (or accepts pasted JSON) and checks manifest schema, keyed-provider funding traps (`M4`, 13 providers), wildcard/unread `peer_policy` keys (`M5`), recursive `${VAR}` & local path leaks (`N4`), BFS reachability from `front_man` (`N7`), strict `sly_data` allow-lists (`N11`), 12-provider secret scanning with Firebase web `apiKey` handling (`F1`), reference runtime parity (`R1`), and unmarked risky-verb actions (`P4`). Honestly marks live-only browser checks (`P1–P6`) as `NEEDS CHROME` instead of faking them.
2. **BFS Network Topology Visualizer:** Clean SVG graph showing host site, `front_man`, sub-agents, `website_*` actions, MCP endpoints, and peer origins — highlighting unreachable nodes with dashed red borders.
3. **Starter Bundle Generator:** Presets (Clinic, Docs, SaaS, Shop) emit valid `agent-manifest.json`, `.hocon`, and `site-actions.js` files with one-click copy/download and live re-audit.
4. **2-Agent Embedded Runtime (`spec_architect` → `remediation_specialist`):** Uses the unmodified official `agentify-website` browser runtime mounted visibly on the page with 4 real `website_*` tools (`get_lab_state`, `audit_manifest_json`, `audit_site_url`, `apply_starter_config`).
5. **Zero-Dependency CLI & GitHub Actions CI (`cli/audit.mjs`):** Run `node cli/audit.mjs https://your-site.example/ --min-score 90` in any terminal or CI pipeline.

### Screenshots (Ready in `screenshots/`)
- `screenshots/01-auditor.png` — Swiss/DevTools split-pane Inspector scoring live site `100/100 (Grade A)`
- `screenshots/02-graph.png` — Deduplicated SVG BFS reachability topology
- `screenshots/03-generator.png` — Spec starter bundle generator

### 90-Second Demo Video Script
- **0:00–0:20:** Open `https://lvchenjia.me/agenticweb-lab/` — show immediate `100/100 (Grade A)` self-audit (`23 pass, 0 warn, 0 fail, 6 needs chrome`), raw wire evidence, and `j`/`k` keyboard navigation.
- **0:20–0:40:** Click **Broken Fixture** — show instant detection of `M4`, `M5`, `N4`, `N7`, `N9`, `N11` (`sly_data: "*"`), `F1` (masked leaked key), `R1`, and `P4`.
- **0:40–0:55:** Switch to **Topology** — show the clean 2-agent SVG graph (`spec_architect` → `remediation_specialist` → `website_*` actions).
- **0:55–1:15:** Switch to **Generator** — load **Clinic** preset and send to Inspector (`100/100`).
- **1:15–1:30:** Scroll to the **Embedded OAW Runtime** below and show the CLI command running in terminal (`node cli/audit.mjs https://lvchenjia.me/agenticweb-lab/ --min-score 90`).
