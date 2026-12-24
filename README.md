# AgenticWeb Lab

**DevTools for the Open Agentic Web** — a browser-native, zero-backend conformance auditor, network topology visualizer, and starter bundle generator, built *as* a spec-compliant Open Agentic Website.

## Features

1. **Live Site & Manifest Auditor**: Fetch any CORS-enabled Open Agentic Website URL (or paste raw `agent-manifest.json` + `.network.json`) and run 17 checks across manifest schema, BYOK openness, `peer_policy` / `allowed_peers` security, `bridge/action-bridge.html`, `.well-known/nsdeploy*.json`, and CORS headers. Outputs a **0–100 Readiness Score (A–D)**, copyable fixes, and a Markdown report.
2. **Interactive Network Graph Visualizer**: Clean SVG topology mapping the host website, front-man agent, sub-agents, `website_*` local actions, and cross-origin peer networks.
3. **Spec Starter Generator**: Pick a preset (Dental Clinic, DevDocs Tool, SaaS Helper, Coffee Store), customize fields and actions, and export valid `agent-manifest.json`, `<name>.hocon`, and `site-actions.js` starter files.
4. **Embedded OAW Browser Runtime**: Powered by the unmodified official `agentify-website` runtime with visitor-controlled BYOK (Otari, OpenRouter, or any OpenAI-compatible provider). Registers 4 local `website_*` actions (`get_lab_state`, `audit_manifest_json`, `audit_site_url`, `apply_starter_config`).

## Run Locally (with CORS headers)

```bash
./serve.sh
# Opens at http://127.0.0.1:8085/
```

## Validate Official Spec Conformance

```bash
node ../oaw-entry-ref/skills/agentify-website/scripts/build_network.mjs \
  agenticweb_lab.hocon --manifest agent-manifest.json --check
```

## Deploy to GitHub Pages (Free Static Hosting)

1. Create a public GitHub repo (e.g. `agenticweb-lab`).
2. Push this entire folder (including `.well-known/`, `bridge/`, `runtime/`, `agent-manifest.json`, and `agenticweb_lab.network.json`).
3. Enable **Settings → Pages → Deploy from branch (`main` / `/root`)**.
4. Note: GitHub Pages serves static files over HTTPS with `Access-Control-Allow-Origin: *` automatically!

## License

MIT
