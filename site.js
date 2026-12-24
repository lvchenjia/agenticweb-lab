// Wires the UI tabs, auditor, SVG network graph, starter generator, and official OAW runtime.
import { App } from "./script.js";
import { STARTER_PRESETS } from "./generator.js";

const toast = document.getElementById("toast");
function notify(msg) {
  toast.textContent = msg;
  toast.style.display = "block";
  clearTimeout(window.__t);
  window.__t = setTimeout(() => { toast.style.display = "none"; }, 2600);
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
}

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
document.getElementById("openGenBtn").addEventListener("click", () => switchTab("generator"));

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderReport(report, target) {
  if (!report) return;
  const scoreEl = document.getElementById("kpiScore");
  scoreEl.textContent = `${report.score}`;
  scoreEl.className = `val ${report.score >= 85 ? "pass" : report.score >= 60 ? "warn" : "fail"}`;
  document.getElementById("kpiGrade").textContent = report.grade;
  document.getElementById("kpiPW").textContent = `${report.counts.pass} / ${report.counts.warn}`;
  document.getElementById("kpiFail").textContent = `${report.counts.fail}`;
  document.getElementById("auditedTargetLabel").textContent = `Target: ${target}`;

  const list = document.getElementById("checkList");
  list.innerHTML = report.checks.map((c) => `
    <div class="check-item ${c.status}">
      <span class="status-tag tag-${c.status}">${c.status}</span>
      <div style="flex:1;">
        <div style="font-weight:700;font-size:13px;">${esc(c.category)} · ${esc(c.title)}</div>
        <div class="muted">${esc(c.detail)}</div>
        ${c.status !== "pass" && c.fix ? `<div class="check-fix">Fix: ${esc(c.fix)}</div>` : ""}
      </div>
    </div>
  `).join("");

  renderGraph(report.graph);
}

function renderGraph(graph) {
  const box = document.getElementById("graphBox");
  const stats = document.getElementById("graphStatsLabel");
  const nodes = graph?.nodes || [];
  const edges = graph?.edges || [];
  stats.textContent = `${nodes.length} nodes · ${edges.length} edges`;
  if (!nodes.length) {
    box.innerHTML = '<div style="color:#94a3b8;text-align:center;padding:80px 0;">Run an audit to visualize the agent network graph.</div>';
    return;
  }

  const colors = { site: "#38bdf8", front: "#14b8a6", agent: "#818cf8", tool: "#fbbf24", peer: "#fb7185" };
  const cols = ["site", "front", "agent", "tool", "peer"];
  const grouped = {};
  cols.forEach((k) => { grouped[k] = []; });
  nodes.forEach((n) => { (grouped[n.kind] || grouped.agent).push(n); });

  const activeCols = cols.filter((k) => grouped[k].length > 0);
  const colGap = 230;
  const rowGap = 76;
  const maxRows = Math.max(...activeCols.map((k) => grouped[k].length));
  const width = Math.max(760, activeCols.length * colGap + 80);
  const height = Math.max(320, maxRows * rowGap + 100);

  const pos = {};
  activeCols.forEach((kind, ci) => {
    const arr = grouped[kind];
    const x = 110 + ci * colGap;
    const totalH = (arr.length - 1) * rowGap;
    const startY = (height - totalH) / 2;
    arr.forEach((n, ri) => {
      pos[n.id] = { x, y: startY + ri * rowGap, node: n };
    });
  });

  const edgeSvg = edges.map((e) => {
    const a = pos[e.from];
    const b = pos[e.to];
    if (!a || !b) return "";
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2 - 6;
    return `
      <path d="M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}"
            fill="none" stroke="#475569" stroke-width="2" />
      <text x="${mx}" y="${my}" fill="#94a3b8" font-size="10" text-anchor="middle">${esc(e.label)}</text>
    `;
  }).join("");

  const nodeSvg = Object.values(pos).map(({ x, y, node }) => {
    const col = colors[node.kind] || "#94a3b8";
    const label = node.label.length > 22 ? node.label.slice(0, 20) + "…" : node.label;
    return `
      <g>
        <rect x="${x - 84}" y="${y - 22}" width="168" height="44" rx="10" fill="#1e293b" stroke="${col}" stroke-width="2" />
        <text x="${x}" y="${y + 4}" fill="#f8fafc" font-size="12" font-weight="600" text-anchor="middle">${esc(label)}</text>
      </g>
    `;
  }).join("");

  box.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${edgeSvg}${nodeSvg}</svg>`;
}

function syncGeneratorOutputs() {
  const b = App.getBundle();
  document.getElementById("outManifestName").textContent = b.filenameManifest;
  document.getElementById("outHoconName").textContent = b.filenameHocon;
  document.getElementById("outManifest").textContent = b.manifestJson;
  document.getElementById("outHocon").textContent = b.hocon;
  document.getElementById("outActions").textContent = b.actionsJs;
}

function fillGeneratorForm(cfg) {
  document.getElementById("gBrand").value = cfg.brand || "";
  document.getElementById("gNetwork").value = cfg.network || "";
  document.getElementById("gFrontMan").value = cfg.front_man || "";
  document.getElementById("gDesc").value = cfg.description || "";
  document.getElementById("gModel").value = cfg.model || "alibaba/qwen3.8-flash";
  document.getElementById("gPrimary").value = cfg.primary || "#0f766e";
  document.getElementById("gTools").value = cfg.tools || "";
  document.getElementById("gPeers").value = cfg.peers || "";
  syncGeneratorOutputs();
}

function readGeneratorForm() {
  App.generatorInput = {
    brand: document.getElementById("gBrand").value,
    network: document.getElementById("gNetwork").value,
    front_man: document.getElementById("gFrontMan").value,
    description: document.getElementById("gDesc").value,
    model: document.getElementById("gModel").value,
    primary: document.getElementById("gPrimary").value,
    tools: document.getElementById("gTools").value,
    peers: document.getElementById("gPeers").value,
  };
  syncGeneratorOutputs();
}

["gBrand", "gNetwork", "gFrontMan", "gDesc", "gModel", "gPrimary", "gTools", "gPeers"].forEach((id) => {
  document.getElementById(id).addEventListener("input", readGeneratorForm);
});

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = STARTER_PRESETS[btn.dataset.preset];
    if (!preset) return;
    App.generatorInput = { ...preset };
    fillGeneratorForm(App.generatorInput);
    notify(`Loaded ${btn.textContent} preset`);
  });
});

function copyText(text, label) {
  navigator.clipboard.writeText(text).then(() => notify(`Copied ${label}`));
}
function downloadFile(content, filename) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

document.getElementById("copyManifestBtn").addEventListener("click", () => copyText(App.getBundle().manifestJson, "agent-manifest.json"));
document.getElementById("dlManifestBtn").addEventListener("click", () => { const b = App.getBundle(); downloadFile(b.manifestJson, b.filenameManifest); });
document.getElementById("copyHoconBtn").addEventListener("click", () => copyText(App.getBundle().hocon, App.getBundle().filenameHocon));
document.getElementById("dlHoconBtn").addEventListener("click", () => { const b = App.getBundle(); downloadFile(b.hocon, b.filenameHocon); });
document.getElementById("copyActionsBtn").addEventListener("click", () => copyText(App.getBundle().actionsJs, "site-actions.js"));
document.getElementById("dlActionsBtn").addEventListener("click", () => { const b = App.getBundle(); downloadFile(b.actionsJs, b.filenameActions); });

document.getElementById("auditGeneratedBtn").addEventListener("click", () => {
  const b = App.getBundle();
  document.getElementById("manifestText").value = b.manifestJson;
  document.getElementById("networkText").value = "";
  const res = App.auditManifestText(b.manifestJson);
  if (res.ok) {
    renderReport(res.report, "generated starter bundle");
    switchTab("auditor");
    notify(`Audited generated bundle: ${res.report.score}/100 (${res.report.grade})`);
  }
});

async function runSelfAudit() {
  switchTab("auditor");
  const res = await App.auditSelf();
  if (res.ok) {
    document.getElementById("manifestText").value = JSON.stringify(App.lastManifest, null, 2);
    document.getElementById("networkText").value = App.lastNetwork ? JSON.stringify(App.lastNetwork, null, 2) : "";
    renderReport(res.report, res.target);
    notify(`Self-audit complete: ${res.report.score}/100 (${res.report.grade})`);
  } else {
    notify(res.reason || "Self-audit failed");
  }
}

document.getElementById("selfAuditBtn").addEventListener("click", runSelfAudit);
document.getElementById("selfAuditBtn2").addEventListener("click", runSelfAudit);

document.getElementById("auditUrlBtn").addEventListener("click", async () => {
  const url = document.getElementById("siteUrlInput").value.trim();
  if (!url) { notify("Enter an Open Agentic Website URL"); return; }
  notify("Fetching manifest and running probes…");
  const res = await App.auditUrl(url);
  if (res.ok) {
    document.getElementById("manifestText").value = JSON.stringify(App.lastManifest, null, 2);
    document.getElementById("networkText").value = App.lastNetwork ? JSON.stringify(App.lastNetwork, null, 2) : "";
    renderReport(res.report, res.target);
    notify(`Audit complete: ${res.report.score}/100 (${res.report.grade})`);
  } else {
    notify(res.reason);
  }
});

document.getElementById("auditJsonBtn").addEventListener("click", () => {
  const res = App.auditManifestText(
    document.getElementById("manifestText").value,
    document.getElementById("networkText").value
  );
  if (res.ok) {
    renderReport(res.report, res.target);
    notify(`Validated JSON: ${res.report.score}/100 (${res.report.grade})`);
  } else {
    notify(res.reason);
  }
});

document.getElementById("loadBrokenSampleBtn").addEventListener("click", () => {
  const broken = {
    brand: "",
    networks: [{ name: "demo", front_man: "helper", hocon: "./missing.txt" }],
    allowed_peers: ["http://insecure.example.com"],
    deployment: { mode: "static", direct_byok: false },
  };
  const txt = JSON.stringify(broken, null, 2);
  document.getElementById("manifestText").value = txt;
  document.getElementById("networkText").value = "";
  const res = App.auditManifestText(txt);
  if (res.ok) renderReport(res.report, "sample with issues");
  notify("Loaded sample manifest with issues");
});

document.getElementById("copyFixReportBtn").addEventListener("click", () => {
  if (!App.lastReport) { notify("Run an audit first"); return; }
  const r = App.lastReport;
  const lines = [
    `# AgenticWeb Lab Audit Report`,
    `- Target: ${App.lastTarget}`,
    `- Score: **${r.score}/100 (${r.grade})**`,
    `- Passed: ${r.counts.pass} | Warnings: ${r.counts.warn} | Failed: ${r.counts.fail}`,
    ``,
    ...r.checks.map((c) => `- [${c.status.toUpperCase()}] **${c.title}** — ${c.detail}${c.status !== "pass" && c.fix ? ` (Fix: ${c.fix})` : ""}`),
  ];
  copyText(lines.join("\n"), "Markdown audit report");
});

App.setChangeListener(() => {
  if (App.lastReport) renderReport(App.lastReport, App.lastTarget);
  fillGeneratorForm(App.generatorInput);
});

async function bootRuntime() {
  const status = document.getElementById("assistant-status");
  const siteBase = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const booted = await boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });
    const needsKey = !booted.engine.mockLLM && !booted.engine.publisherFundedLLM && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
    status.textContent = needsKey
      ? "Runtime ready. Add your Otari / OpenRouter / OpenAI-compatible API key in AI model settings below to chat with Spec Architect."
      : "Spec Architect connected and ready to call website_* tools.";
  } catch (err) {
    status.textContent = "Browser runtime could not initialize (serve via HTTP/HTTPS, not file://). The Auditor, Graph, and Generator still work.";
    console.warn("OAW runtime init warning:", err);
  }
}

fillGeneratorForm(App.generatorInput);
runSelfAudit();
bootRuntime();
