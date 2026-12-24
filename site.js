// Wires the Swiss/DevTools workbench UI to LabApp, SVG topology, generator, and OAW runtime.
import { App } from "./script.js?v=3";
import { STARTER_PRESETS } from "./generator.js?v=3";

let currentFilter = "all";
let selectedIndex = 0;

const toast = document.getElementById("toast");
function notify(msg) {
  toast.textContent = msg;
  toast.style.display = "block";
  clearTimeout(window.__t);
  window.__t = setTimeout(() => { toast.style.display = "none"; }, 2400);
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function switchTab(name) {
  if (name === "assistant") {
    document.getElementById("panel-assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
}

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

function getFilteredChecks() {
  const all = App.lastReport?.checks || [];
  if (currentFilter === "all") return all;
  return all.filter((c) => c.status === currentFilter);
}

function renderInspector(check) {
  const box = document.getElementById("detailInspector");
  if (!check) {
    box.innerHTML = `<div class="section-label">Check Inspector</div><div style="color:var(--ink-3);font-size:12px;">No check matches the current filter.</div>`;
    return;
  }
  const statusLabel = check.status === "needs_chrome" ? "NEEDS CHROME" : check.status.toUpperCase();
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <span class="mono" style="font-weight:700;font-size:12px;">${esc(check.code)} · ${esc(check.id)}</span>
      <span class="status-box s-${esc(check.status)}">${esc(statusLabel)}</span>
    </div>
    <div class="inspector-title">${esc(check.title)}</div>
    <div style="font-size:12px;color:var(--ink-2);margin-bottom:10px;">${esc(check.detail)}</div>
    <div class="kv-row"><span>category</span><span>${esc(check.category)}</span></div>
    <div class="kv-row"><span>spec</span><span>${esc(check.section || "—")}</span></div>
    <div class="kv-row"><span>basis</span><span>${esc(check.basis || "spec")}</span></div>
    <div class="kv-row"><span>weight</span><span>${esc(check.weight ?? 0)}</span></div>
    ${check.evidence ? `<div style="margin-top:10px;"><div class="section-label">Evidence / Wire</div><pre class="evidence-pre">${esc(check.evidence)}</pre></div>` : ""}
    ${check.fix ? `<div style="margin-top:10px;"><div class="section-label">Remediation</div><pre class="evidence-pre">${esc(check.fix)}</pre></div>` : ""}
  `;
}

function renderTable() {
  const checks = getFilteredChecks();
  if (selectedIndex >= checks.length) selectedIndex = Math.max(0, checks.length - 1);
  const tbody = document.getElementById("checkList");
  if (!checks.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="padding:18px;color:var(--ink-3);font-family:var(--mono);">No checks in filter "${esc(currentFilter)}".</td></tr>`;
    renderInspector(null);
    return;
  }

  tbody.innerHTML = checks.map((c, idx) => {
    const label = c.status === "needs_chrome" ? "CHROME" : c.status.toUpperCase();
    return `
      <tr class="finding-row ${idx === selectedIndex ? "selected" : ""}" data-idx="${idx}">
        <td class="code-cell">${esc(c.code)}<span class="id-sub">${esc(c.id)}</span></td>
        <td><span class="status-box s-${esc(c.status)}">${esc(label)}</span></td>
        <td>${esc(c.detail)}</td>
        <td class="mono" style="font-size:11px;color:var(--ink-3);white-space:nowrap;">${esc(c.section || "—")}</td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("tr.finding-row").forEach((tr) => {
    tr.addEventListener("click", () => {
      selectedIndex = Number(tr.dataset.idx);
      renderTable();
    });
  });

  renderInspector(checks[selectedIndex]);
}

function renderReport(report, target) {
  if (!report) return;
  const scoreEl = document.getElementById("kpiScore");
  scoreEl.textContent = `${report.score}`;
  scoreEl.className = `metric-val ${report.counts.fail > 0 ? "fail" : report.score >= 85 ? "pass" : "warn"}`;
  document.getElementById("kpiGrade").textContent = report.grade;
  document.getElementById("kpiPass").textContent = report.counts.pass;
  document.getElementById("kpiWarn").textContent = report.counts.warn;
  document.getElementById("kpiFail").textContent = report.counts.fail;
  document.getElementById("kpiChrome").textContent = report.counts.needsChrome ?? 0;
  document.getElementById("auditedTargetLabel").textContent = `target: ${target}`;

  // Select first fail/warn by default for instant usefulness
  const firstProblem = report.checks.findIndex((c) => c.status === "fail" || c.status === "warn");
  selectedIndex = firstProblem >= 0 ? firstProblem : 0;

  renderTable();
  renderGraph(report.graph);
}

function renderGraph(graph) {
  const box = document.getElementById("graphBox");
  const stats = document.getElementById("graphStatsLabel");
  const nodes = graph?.nodes || [];
  const edges = graph?.edges || [];
  const orphans = nodes.filter((n) => n.unreachable).length;
  stats.textContent = `${nodes.length} nodes · ${edges.length} edges${orphans ? ` · ${orphans} unreachable` : ""}`;
  if (!nodes.length) {
    box.innerHTML = `<div class="mono" style="color:var(--ink-3);padding:60px;text-align:center;">No graph nodes. Run an audit with .network.json loaded.</div>`;
    return;
  }

  const styleMap = {
    site: { fill: "#f4f4f5", stroke: "#111111", text: "#111111" },
    front: { fill: "#ecfdf5", stroke: "#065f46", text: "#065f46" },
    agent: { fill: "#ffffff", stroke: "#3f3f46", text: "#111111" },
    tool: { fill: "#fffbeb", stroke: "#92400e", text: "#92400e" },
    mcp: { fill: "#eff6ff", stroke: "#1d4ed8", text: "#1e3a8a" },
    peer: { fill: "#fef2f2", stroke: "#991b1b", text: "#991b1b" },
  };
  const cols = ["site", "front", "agent", "tool", "mcp", "peer"];
  const grouped = {};
  cols.forEach((k) => { grouped[k] = []; });
  nodes.forEach((n) => { (grouped[n.kind] || grouped.agent).push(n); });
  const activeCols = cols.filter((k) => grouped[k].length > 0);

  const colGap = 220;
  const rowGap = 64;
  const maxRows = Math.max(...activeCols.map((k) => grouped[k].length));
  const width = Math.max(760, activeCols.length * colGap + 80);
  const height = Math.max(300, maxRows * rowGap + 90);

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
    return `
      <path d="M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}"
            fill="none" stroke="#a1a1aa" stroke-width="1.25" />
      <text x="${mx}" y="${(a.y + b.y) / 2 - 5}" fill="#71717a" font-family="IBM Plex Mono, monospace" font-size="9" text-anchor="middle">${esc(e.label)}</text>
    `;
  }).join("");

  const nodeSvg = Object.values(pos).map(({ x, y, node }) => {
    const st = styleMap[node.kind] || styleMap.agent;
    const label = node.label.length > 22 ? node.label.slice(0, 20) + "…" : node.label;
    const dash = node.unreachable ? 'stroke-dasharray="4 3"' : "";
    const stroke = node.unreachable ? "#991b1b" : st.stroke;
    const fill = node.unreachable ? "#fef2f2" : st.fill;
    return `
      <g>
        <rect x="${x - 86}" y="${y - 19}" width="172" height="38" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.5" ${dash} />
        <text x="${x}" y="${y + 4}" fill="${st.text}" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600" text-anchor="middle">${esc(label)}</text>
      </g>
    `;
  }).join("");

  box.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${edgeSvg}${nodeSvg}</svg>`;
}

// Filters
document.querySelectorAll("#filterBar .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#filterBar .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    currentFilter = chip.dataset.filter;
    selectedIndex = 0;
    renderTable();
  });
});

// Keyboard shortcuts: / focuses URL, j/k navigates findings
document.addEventListener("keydown", (e) => {
  if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  if (e.key === "/") {
    e.preventDefault();
    document.getElementById("siteUrlInput").focus();
  } else if (e.key === "j") {
    const max = getFilteredChecks().length - 1;
    if (selectedIndex < max) { selectedIndex += 1; renderTable(); }
  } else if (e.key === "k") {
    if (selectedIndex > 0) { selectedIndex -= 1; renderTable(); }
  }
});

// Generator wiring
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
  document.getElementById("gPrimary").value = cfg.primary || "#111111";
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
    notify(`Loaded preset: ${btn.textContent}`);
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
    notify(`Score: ${res.report.score}/100 (${res.report.grade})`);
  }
});

async function runSelfAudit() {
  switchTab("auditor");
  const res = await App.auditSelf();
  if (res.ok) {
    document.getElementById("manifestText").value = JSON.stringify(App.lastManifest, null, 2);
    document.getElementById("networkText").value = App.lastNetwork ? JSON.stringify(App.lastNetwork, null, 2) : "";
    renderReport(res.report, res.target);
  } else {
    notify(res.reason || "Self-audit failed");
  }
}

document.getElementById("selfAuditBtn").addEventListener("click", runSelfAudit);

async function probeExternal(url) {
  switchTab("auditor");
  document.getElementById("siteUrlInput").value = url;
  notify(`Probing ${url}…`);
  const res = await App.auditUrl(url);
  if (res.ok) {
    document.getElementById("manifestText").value = App.lastManifest ? JSON.stringify(App.lastManifest, null, 2) : "";
    document.getElementById("networkText").value = App.lastNetwork ? JSON.stringify(App.lastNetwork, null, 2) : "";
    renderReport(res.report, res.target);
    notify(`${res.report.score}/100 (${res.report.grade})`);
  } else {
    notify(res.reason);
  }
}

document.getElementById("auditUrlBtn").addEventListener("click", () => {
  const url = document.getElementById("siteUrlInput").value.trim();
  if (!url) { notify("Enter a site URL"); return; }
  probeExternal(url);
});
document.getElementById("siteUrlInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("auditUrlBtn").click();
});
document.getElementById("fxWawBtn").addEventListener("click", () => probeExternal("https://worldwideagenticweb.org/"));

document.getElementById("auditJsonBtn").addEventListener("click", () => {
  const res = App.auditManifestText(
    document.getElementById("manifestText").value,
    document.getElementById("networkText").value
  );
  if (res.ok) {
    renderReport(res.report, "pasted JSON");
    notify(`Validated: ${res.report.score}/100 (${res.report.grade})`);
  } else {
    notify(res.reason);
  }
});

// Broken fixture exercising M4, M5, N4, N7, N11, F1, R1, P4
document.getElementById("fxBrokenBtn").addEventListener("click", () => {
  const badManifest = {
    brand: "Broken Fixture",
    networks: [{ name: "bad net!", front_man: "helper", hocon: "./bad.network.json" }],
    llm_router: { base_url: "https://api.openai.com/v1", publisher_funded: true, mock: true },
    allowed_peers: ["https://*.github.io", "http://insecure.example"],
    peer_policy: { mode: "closed", allowed_origins: ["https://ignored.example"] },
    actions: { version: 1, module: "./site-actions.js", agentTools: ["place_order", "delete_account"] },
    deployment: { mode: "static", direct_byok: false },
  };
  const badNetwork = {
    allow: { to_downstream: { sly_data: "*" } },
    tools: [
      { name: "other_agent", instructions: "First agent (R1 mismatch)", function: { description: "First" }, tools: [] },
      { name: "helper", instructions: "Call https://${ENV_HOST}/mcp", function: { description: "Front man" }, tools: ["website_place_order", "https://peer.example/a.network.json"] },
      { name: "orphan_agent", instructions: "Unreachable", function: { description: "Orphan" }, tools: [] },
    ],
    debug_key: "sk-ant-api03-TESTFAKEKEY00000000000000",
  };
  const mTxt = JSON.stringify(badManifest, null, 2);
  const nTxt = JSON.stringify(badNetwork, null, 2);
  document.getElementById("manifestText").value = mTxt;
  document.getElementById("networkText").value = nTxt;
  const res = App.auditManifestText(mTxt, nTxt);
  if (res.ok) {
    renderReport(res.report, "broken-fixture (synthetic)");
    switchTab("auditor");
    notify(`Fixture loaded: ${res.report.counts.fail} fail, ${res.report.counts.warn} warn`);
  }
});

document.getElementById("copyJsonBtn").addEventListener("click", () => {
  if (!App.lastReport) return;
  copyText(JSON.stringify({ target: App.lastTarget, ...App.lastReport }, null, 2), "JSON report");
});

document.getElementById("copyMdBtn").addEventListener("click", () => {
  if (!App.lastReport) return;
  const r = App.lastReport;
  const lines = [
    `# agenticweb-lab audit`,
    `Target: ${App.lastTarget}`,
    `Score: ${r.score}/100 (Grade ${r.grade}) | pass=${r.counts.pass} warn=${r.counts.warn} fail=${r.counts.fail} needs_chrome=${r.counts.needsChrome ?? 0}`,
    ``,
    ...r.checks.map((c) => `- [${c.status.toUpperCase()}] ${c.code} ${c.id} — ${c.detail}${c.fix ? ` (Fix: ${c.fix})` : ""}`),
  ];
  copyText(lines.join("\n"), "Markdown report");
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
      ? "Runtime booted. Provide your Otari / OpenRouter / OpenAI-compatible key below to call website_* tools."
      : "spec_architect connected.";
  } catch (err) {
    status.textContent = "Runtime requires HTTP/HTTPS origin. Inspector, Topology, and Generator remain active.";
    console.warn("OAW runtime init warning:", err);
  }
}

fillGeneratorForm(App.generatorInput);
runSelfAudit();
bootRuntime();
