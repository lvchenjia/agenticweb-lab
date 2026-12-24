# Devpost Submission Package — Open Agentic Web Challenge ($10,000 Cash + $2,750 Otari Credits)

- **Deadline:** January 11, 2027 (8:00 AM PT)
- **Devpost Link:** https://cognizant-agenticweb.devpost.com/
- **Project Name:** **AgenticWeb Lab**
- **Tagline:** DevTools for the Open Agentic Web — audit any agentic site, visualize its network graph, and generate spec-compliant starter bundles right in the browser.

---

## Copy-Paste Description for Devpost

### Inspiration
As developers begin publishing Open Agentic Websites, every team runs into the same friction: manually checking `agent-manifest.json`, matching `front_man` names and `sample_queries` to `.network.json`, verifying CORS headers, remembering `.well-known/nsdeploy*.json` and `bridge/action-bridge.html`, and reasoning about `peer_policy` safety. Just as the classic web needed Lighthouse and DevTools, the Open Agentic Web needs browser-native developer infrastructure.

### What It Does
**AgenticWeb Lab** is both a **developer tool** and a **live, spec-compliant Open Agentic Website** (100% static, zero backend, BYOK):
1. **Site & Manifest Auditor (17 checks, 0–100 score):** Fetches any public, CORS-enabled Open Agentic Website URL (or accepts pasted JSON) and validates manifest schema, BYOK openness, `peer_policy` / `allowed_peers` HTTPS safety, `actions.bridge`, `.well-known/nsdeploy*.json`, and CORS headers. Produces actionable fix snippets and a copyable Markdown audit report.
2. **Interactive Network Graph Visualizer:** Automatically maps the host website, front-man agent, sub-agents, `website_*` local actions, and cross-origin peer links as an SVG topology.
3. **Spec Starter Generator:** Includes presets (Dental Clinic, DevDocs Tool, SaaS Helper, Coffee Store) that generate valid `agent-manifest.json`, `<name>.hocon`, and `site-actions.js` starter files with one-click copy/download and live re-audit.
4. **Embedded Spec Architect Assistant:** Uses the unmodified official Open Agentic Web browser runtime (`runtime/`). Visitors bring their own Otari / OpenRouter / OpenAI-compatible key and ask the agent to audit URLs, inspect warnings, or configure the Starter Generator via 4 real `website_*` actions.

### How We Built It
- Pure HTML, CSS, ES modules, and SVG — zero backend, runs completely client-side and deploys free on GitHub Pages.
- Uses the unmodified official browser runtime from `cognizant-ai-labs/agentic-web`.
- Verified zero-error & zero-warning against `node skills/agentify-website/scripts/build_network.mjs agenticweb_lab.hocon --manifest agent-manifest.json --check`.

### Verified Test Results
- Self-audit score: **100/100 (Grade A, 17 pass / 0 warn / 0 fail)**
- Generated starter bundle audit: **100/100 (Grade A, 12 pass / 0 warn / 0 fail)**
- Broken manifest sample accurately flags invalid `.hocon` extension, insecure `http://` peer origin, and disabled BYOK (**61/100, Grade C, 2 fail**)

---

## 90-Second Demo Video Script (Under 2 Min Recommended)

- **0:00–0:15:** Show the live GitHub Pages URL. Explain: *"AgenticWeb Lab is Lighthouse + DevTools for the Open Agentic Web — zero backend, 100% browser-native."*
- **0:15–0:35:** Click **Audit This Site** → show **100/100 (Grade A)** across all 17 checks, then click **Load Sample With Issues** → show instant failure detection (invalid hocon path, insecure HTTP peer, BYOK disabled) and copyable fix snippets.
- **0:35–0:50:** Switch to **2. Network Graph** → show the clean SVG topology of host site → `spec_architect` → 4 `website_*` actions.
- **0:50–1:10:** Switch to **3. Starter Generator** → click **Dental Clinic** preset → click **Send to Auditor & Graph** → show it immediately scores 100/100 and generates `agent-manifest.json`, `.hocon`, and `site-actions.js`.
- **1:10–1:30:** Switch to **4. Live Spec Assistant** → show the official OAW runtime mounted with BYOK settings (Otari / OpenRouter) and ask it to inspect the current audit state.

---

## Your 4-Step Submission Checklist (~15 Minutes)

1. **Push to GitHub & enable GitHub Pages** (free HTTPS + automatic `Access-Control-Allow-Origin: *`).
2. **Record the 90-second screen video** above and upload to YouTube (Public or Unlisted).
3. **Optional (Recommended):** Claim free Otari credits on Devpost/otari.ai and test 1 chat turn in Tab 4 before recording.
4. **Submit on Devpost** before **January 11, 2027 (8:00 AM PT)** with the live GitHub Pages URL, video link, screenshots, and description above.
