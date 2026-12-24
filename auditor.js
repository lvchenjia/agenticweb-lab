// Open Agentic Web conformance auditor (MVP Profile 0.3, S1-R1 static checks + P1-P6 static readiness).
// Pure ES module: runs in both browser and Node.js CLI with zero dependencies.

const KEYED_PROVIDERS = [
  "api.openai.com",
  "api.otari.ai",
  "eu.api.otari.ai",
  "openrouter.ai",
  "generativelanguage.googleapis.com",
  "api.anthropic.com",
  "api.groq.com",
  "api.mistral.ai",
  "api.deepseek.com",
  "api.x.ai",
  "api.together.xyz",
  "api.fireworks.ai",
  "router.huggingface.co",
];

const SECRET_PATTERNS = [
  { name: "Anthropic", re: /\bsk-ant-[A-Za-z0-9_-]{12,}/g },
  { name: "OpenRouter", re: /\bsk-or-v1-[A-Za-z0-9]{16,}/g },
  { name: "OpenAI scoped", re: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{16,}/g },
  { name: "OpenAI legacy", re: /\bsk-[A-Za-z0-9]{20,}/g },
  { name: "Google API", re: /\bAIza[0-9A-Za-z_-]{20,}/g },
  { name: "Google OAuth/AQ", re: /\bAQ\.[0-9A-Za-z_-]{20,}/g },
  { name: "Groq", re: /\bgsk_[A-Za-z0-9]{20,}/g },
  { name: "Otari", re: /\botk_[A-Za-z0-9_-]{16,}/g },
  { name: "Hugging Face", re: /\bhf_[A-Za-z0-9]{20,}/g },
  { name: "xAI", re: /\bxai-[A-Za-z0-9]{20,}/g },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g },
  { name: "Bearer header", re: /"authorization"\s*:\s*"Bearer\s+([^"\s]{12,})"/gi },
];

const RISKY_VERB_RE = /^(?:place|book|pay|buy|purchase|checkout|reserve|send|submit|delete|remove|cancel|transfer|charge)(?:_|$)/i;
const LOCAL_PATH_RE = /(?:file:\/\/|\/Users\/|\/home\/|[A-Za-z]:\\)/;
const SUBSTITUTION_RE = /\$\{[A-Za-z0-9_.:-]+\}/;
const PARTNER_FILE_SUFFIX_RE = /\.(?:json|hocon|js|mjs|html?)$/i;
const URL_SAFE_NET_RE = /^[A-Za-z0-9._-]+$/;

function isLoopbackHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

function safeParseUrl(raw) {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function maskSecret(str) {
  return str.length > 8 ? `${str.slice(0, 8)}...` : "****";
}

function isKeyedProviderUrl(raw) {
  const u = safeParseUrl(raw);
  if (!u) return false;
  const host = u.hostname.toLowerCase();
  return KEYED_PROVIDERS.some((p) => host === p || host.endsWith(`.${p}`));
}

function hasFirebaseContext(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  if (typeof obj.authDomain === "string" && obj.authDomain.length > 0) return true;
  if (typeof obj.appId === "string" && /^1:\d+:web:[0-9a-f]+$/i.test(obj.appId)) return true;
  return false;
}

function collectActionNames(manifest) {
  const out = { strings: [], objects: [], irreversible: new Set(), all: [] };
  const actions = manifest?.actions;
  if (!actions || typeof actions !== "object") return out;

  const list = Array.isArray(actions.agentTools)
    ? actions.agentTools
    : Array.isArray(actions.agent_tools)
      ? actions.agent_tools
      : [];

  for (const item of list) {
    if (typeof item === "string") {
      out.strings.push(item);
      out.all.push(item);
    } else if (item && typeof item === "object") {
      out.objects.push(item);
      const name = item.name || item.id;
      if (typeof name === "string") {
        out.all.push(name);
        if (item.irreversible === true || item.effect === "irreversible") {
          out.irreversible.add(name);
        }
      }
    }
  }

  const effIrr = actions.effects?.irreversible;
  if (Array.isArray(effIrr)) {
    for (const n of effIrr) {
      if (typeof n === "string") out.irreversible.add(n);
    }
  }
  return out;
}

function walkDataOnly(val, path, findings, depth = 0) {
  if (depth > 64) {
    findings.push({ severity: "warn", path, msg: "Nesting exceeds 64 levels." });
    return;
  }
  if (typeof val === "string") {
    if (SUBSTITUTION_RE.test(val)) {
      findings.push({ severity: "fail", path, msg: `Unresolved substitution in "${val.slice(0, 60)}"` });
    }
    if (LOCAL_PATH_RE.test(val)) {
      findings.push({ severity: "warn", path, msg: `Publisher-local path reference in "${val.slice(0, 60)}"` });
    }
    return;
  }
  if (Array.isArray(val)) {
    val.forEach((item, i) => walkDataOnly(item, `${path}[${i}]`, findings, depth + 1));
    return;
  }
  if (val && typeof val === "object") {
    for (const [k, v] of Object.entries(val)) {
      walkDataOnly(v, `${path}.${k}`, findings, depth + 1);
    }
  }
}

function scanSecretsInObject(rootObj, label) {
  const hits = [];
  const firebaseKeys = new Set();

  function walk(val, path, parentObj, keyName) {
    if (typeof val === "string") {
      for (const pat of SECRET_PATTERNS) {
        pat.re.lastIndex = 0;
        let m;
        while ((m = pat.re.exec(val)) !== null) {
          const match = m[1] || m[0];
          const isFb = pat.name === "Google API" && keyName === "apiKey" && hasFirebaseContext(parentObj);
          if (isFb) {
            firebaseKeys.add(match);
            hits.push({ severity: "warn", provider: "Firebase web apiKey", path, masked: maskSecret(match), raw: match });
          } else {
            hits.push({ severity: "fail", provider: pat.name, path, masked: maskSecret(match), raw: match });
          }
        }
      }
      return;
    }
    if (Array.isArray(val)) {
      val.forEach((item, i) => walk(item, `${path}[${i}]`, val, String(i)));
    } else if (val && typeof val === "object") {
      for (const [k, v] of Object.entries(val)) {
        walk(v, `${path}.${k}`, val, k);
      }
    }
  }

  walk(rootObj, label, null, "");

  // Also check raw JSON string for "authorization": "Bearer ..."
  let rawJson = "";
  try {
    rawJson = JSON.stringify(rootObj);
  } catch {
    rawJson = "";
  }
  if (rawJson) {
    const authRe = /"authorization"\s*:\s*"Bearer\s+([^"\s]{12,})"/gi;
    let m;
    while ((m = authRe.exec(rawJson)) !== null) {
      if (!hits.some((h) => h.raw === m[1])) {
        hits.push({ severity: "fail", provider: "Bearer header", path: label, masked: maskSecret(m[1]), raw: m[1] });
      }
    }
  }

  // If a Firebase key is reused outside Firebase config, upgrade to fail.
  for (const h of hits) {
    if (h.severity === "warn" && firebaseKeys.has(h.raw)) {
      const reusedElsewhere = hits.some((o) => o.raw === h.raw && o.severity === "fail");
      if (reusedElsewhere) h.severity = "fail";
    }
  }

  return hits.map(({ raw, ...rest }) => rest);
}

function inspectSlyData(network) {
  const issues = [];
  const checkNode = (allowObj, path) => {
    if (!allowObj || typeof allowObj !== "object") return;
    const slots = [
      ["to_downstream.sly_data", allowObj.to_downstream?.sly_data],
      ["to_upstream.sly_data", allowObj.to_upstream?.sly_data],
      ["from_downstream.sly_data", allowObj.from_downstream?.sly_data],
      ["sly_data", allowObj.sly_data],
    ];
    for (const [slotName, value] of slots) {
      if (value === undefined || value === null || value === false) continue;
      if (value === true) {
        issues.push({ path: `${path}.${slotName}`, detail: `Boolean true forwards all private context unconditionally.` });
      } else if (value === "*") {
        issues.push({ path: `${path}.${slotName}`, detail: `"*" is treated as a literal field name by Neuro-SAN, not a wildcard.` });
      } else if (Array.isArray(value)) {
        if (value.some((v) => v === "*")) {
          issues.push({ path: `${path}.${slotName}`, detail: `Array contains literal "*"; list explicit field names instead.` });
        }
      } else if (typeof value !== "object") {
        issues.push({ path: `${path}.${slotName}`, detail: `Unexpected type (${typeof value}); use false, string[], or mapping object.` });
      }
    }
  };

  if (network?.allow) checkNode(network.allow, "network.allow");
  const tools = Array.isArray(network?.tools) ? network.tools : [];
  tools.forEach((t, i) => {
    if (t?.allow) checkNode(t.allow, `tools[${i}](${t.name || "?"}).allow`);
  });
  return issues;
}

export class OawAuditor {
  static auditObjects(manifest, network = null, probeResults = null) {
    const checks = [];
    const add = ({ code, id, section, basis = "spec", category, title, status, weight = 4, detail, evidence = "", fix = "" }) => {
      checks.push({ code, id, section, basis, category, title, status, weight, detail, evidence, fix });
    };

    const targetUrl = probeResults?.base || "";
    const parsedTarget = targetUrl ? safeParseUrl(targetUrl) : null;
    const isPublicTarget = parsedTarget ? !isLoopbackHost(parsedTarget.hostname) : true;

    // S1: Site URL discovery & HTML fallback
    if (probeResults) {
      add({
        code: "S1", id: "site.url", section: "§1.2, §4", category: "Discovery",
        title: "Site URL resolves to manifest",
        status: probeResults.htmlFallback ? "fail" : (probeResults.ephemeralHost ? "warn" : "pass"),
        weight: 5,
        detail: probeResults.htmlFallback
          ? "Endpoint returned HTML (SPA fallback) instead of JSON manifest."
          : probeResults.ephemeralHost
            ? `Reachable, but hosted on ephemeral dev domain (${parsedTarget?.hostname}).`
            : `Resolved ${targetUrl}agent-manifest.json.`,
        evidence: probeResults.s1Evidence || `${targetUrl}agent-manifest.json`,
        fix: probeResults.htmlFallback ? "Disable SPA catch-all rewrite for agent-manifest.json and .well-known/ paths." : (probeResults.ephemeralHost ? "Deploy to a permanent HTTPS host (GitHub Pages, Cloudflare Pages, Netlify)." : ""),
      });

      const httpsOk = parsedTarget ? (parsedTarget.protocol === "https:" || isLoopbackHost(parsedTarget.hostname)) : true;
      add({
        code: "S2", id: "site.https", section: "§4, §6", category: "Transport",
        title: "HTTPS transport enforced",
        status: httpsOk ? "pass" : "fail",
        weight: 6,
        detail: httpsOk
          ? (parsedTarget?.protocol === "https:" ? "Served over HTTPS." : "Loopback HTTP allowed for local testing only.")
          : `Plain HTTP is disallowed for public sites (${parsedTarget?.origin}).`,
        evidence: `protocol=${parsedTarget?.protocol || "local"} host=${parsedTarget?.hostname || "local"}`,
        fix: httpsOk ? "" : "Serve the site and all agent artifacts over HTTPS.",
      });
    } else {
      add({
        code: "S1", id: "site.url", section: "§1.2, §4", category: "Discovery",
        title: "Site URL resolution",
        status: "info", weight: 0,
        detail: "Skipped (direct JSON validation mode; no live URL probed).",
      });
      add({
        code: "S2", id: "site.https", section: "§4, §6", category: "Transport",
        title: "HTTPS transport enforced",
        status: "info", weight: 0,
        detail: "Skipped (direct JSON validation mode).",
      });
    }

    // M1: Valid manifest JSON
    const manifestValid = Boolean(manifest && typeof manifest === "object" && !Array.isArray(manifest));
    add({
      code: "M1", id: "manifest.parse", section: "§1, §4", category: "Manifest",
      title: "Valid agent-manifest.json object",
      status: manifestValid ? "pass" : "fail", weight: 10,
      detail: manifestValid ? "Parsed root JSON object." : "Manifest is missing or not a JSON object.",
      evidence: manifestValid ? `keys=[${Object.keys(manifest).join(", ")}]` : String(typeof manifest),
      fix: manifestValid ? "" : "Publish a valid JSON object at agent-manifest.json.",
    });

    if (!manifestValid) {
      return OawAuditor._summarize(checks, null, null);
    }

    // M2: Manifest CORS
    if (probeResults) {
      add({
        code: "M2", id: "manifest.cors", section: "§3.2, §3.3", category: "Transport",
        title: "Manifest CORS header",
        status: probeResults.corsOk ? "pass" : "fail", weight: 6,
        detail: probeResults.corsDetail,
        evidence: probeResults.corsEvidence || "",
        fix: probeResults.corsOk ? "" : "Return Access-Control-Allow-Origin: * on agent-manifest.json and every cross-origin redirect hop.",
      });
    } else {
      add({
        code: "M2", id: "manifest.cors", section: "§3.2, §3.3", category: "Transport",
        title: "Manifest CORS header",
        status: "info", weight: 0,
        detail: "Skipped (enter a live URL to probe Access-Control-Allow-Origin).",
      });
    }

    // M3: networks[] validation
    const networks = Array.isArray(manifest.networks) ? manifest.networks : [];
    const seenNetNames = new Set();
    const m3Problems = [];
    if (networks.length === 0) {
      if (manifest.network_graph || manifest[".network.json"]) {
        m3Problems.push("Found non-standard top-level network key instead of networks[].");
      } else {
        m3Problems.push("networks array is missing or empty.");
      }
    }
    if (networks.length > 20) {
      m3Problems.push(`Declares ${networks.length} networks (spec cap: 20).`);
    }
    networks.forEach((n, i) => {
      if (!n || typeof n !== "object") {
        m3Problems.push(`networks[${i}] is not an object.`);
        return;
      }
      if (!n.name || typeof n.name !== "string") m3Problems.push(`networks[${i}].name missing.`);
      else if (seenNetNames.has(n.name)) m3Problems.push(`Duplicate network name "${n.name}".`);
      else seenNetNames.add(n.name);
      if (!n.front_man || typeof n.front_man !== "string") m3Problems.push(`networks[${i}].front_man missing.`);
      if (!n.hocon || typeof n.hocon !== "string") m3Problems.push(`networks[${i}].hocon missing.`);
    });
    const primaryNet = networks[0] || {};
    add({
      code: "M3", id: "manifest.networks", section: "§1, §2.1", category: "Manifest",
      title: "networks[] declarations valid & unique",
      status: m3Problems.length === 0 ? "pass" : "fail", weight: 10,
      detail: m3Problems.length === 0
        ? `${networks.length} valid network(s); primary "${primaryNet.name}" -> "${primaryNet.front_man}".`
        : m3Problems.join(" "),
      evidence: JSON.stringify(networks.map((n) => ({ name: n?.name, front_man: n?.front_man, hocon: n?.hocon }))),
      fix: m3Problems.length === 0 ? "" : 'Declare unique entries in "networks": [{"name","front_man","hocon"}].',
    });

    // M4: LLM router & keyed-provider trap
    const router = manifest.llm_router || {};
    const baseUrl = typeof router.base_url === "string" ? router.base_url : "";
    const byokRouter = typeof router.byok_router === "string" ? router.byok_router : "";
    const deployment = manifest.deployment || {};
    let m4Status = "pass";
    let m4Detail = baseUrl ? `Router ${baseUrl}; direct_byok=${deployment.direct_byok === true}.` : "No llm_router.base_url configured.";
    let m4Fix = "";

    const baseIsKeyed = baseUrl && isKeyedProviderUrl(baseUrl);
    if ((router.publisher_funded === true || router.mock === true) && baseIsKeyed) {
      m4Status = "warn";
      m4Detail = `Trap: publisher_funded/mock is true, but base_url (${baseUrl}) points to a keyed provider (visitors may hit HTTP 401).`;
      m4Fix = "Point publisher-funded traffic to a keyless proxy, or set mock: false and direct_byok: true.";
    } else if (!baseUrl || baseUrl === "browser://mock" || (safeParseUrl(baseUrl) && isLoopbackHost(safeParseUrl(baseUrl).hostname))) {
      const validByok = byokRouter && (byokRouter.startsWith("/") || byokRouter.startsWith("./") || byokRouter.startsWith("../") || (safeParseUrl(byokRouter)?.protocol === "https:" && !isLoopbackHost(safeParseUrl(byokRouter).hostname)));
      if (!validByok && deployment.direct_byok !== true) {
        m4Status = "review";
        m4Detail = `No public HTTPS router or valid byok_router fallback (base_url="${baseUrl || "unset"}").`;
        m4Fix = 'Configure "llm_router": {"base_url": "https://api.otari.ai/api/v1", "byok_router": "https://api.otari.ai/api/v1", "mock": false}.';
      } else {
        m4Status = "warn";
        m4Detail = `base_url is local/mock ("${baseUrl || "unset"}"), relying on byok_router="${byokRouter || "unset"}".`;
      }
    } else if (!safeParseUrl(baseUrl) || safeParseUrl(baseUrl).protocol !== "https:") {
      m4Status = "fail";
      m4Detail = `llm_router.base_url must be HTTPS (${baseUrl}).`;
      m4Fix = "Use an HTTPS OpenAI-compatible router endpoint.";
    } else if (deployment.direct_byok !== true && router.publisher_funded !== true) {
      m4Status = "warn";
      m4Detail = `Router is set (${baseUrl}), but deployment.direct_byok is not true.`;
      m4Fix = 'Set "deployment.direct_byok": true so visitors control provider keys.';
    }
    add({
      code: "M4", id: "manifest.router", section: "§1, §4, §6", category: "Openness",
      title: "LLM router & BYOK funding config",
      status: m4Status, weight: 8,
      detail: m4Detail,
      evidence: JSON.stringify({ base_url: baseUrl, byok_router: byokRouter, mock: router.mock, publisher_funded: router.publisher_funded, direct_byok: deployment.direct_byok }),
      fix: m4Fix,
    });

    // M5: peer_policy & allowed_peers
    const peerPolicy = manifest.peer_policy || manifest.web_policy || {};
    const mode = peerPolicy.mode || "unset";
    const allowedPeers = Array.isArray(manifest.allowed_peers) ? manifest.allowed_peers : [];
    const wildcards = allowedPeers.filter((p) => typeof p === "string" && p.includes("*"));
    const invalidPeers = allowedPeers.filter((p) => {
      const u = safeParseUrl(p);
      if (!u) return true;
      return u.protocol !== "https:" && !isLoopbackHost(u.hostname);
    });
    const unreadPolicyKeys = ["allowed_origins", "allow_origins"].filter((k) => Array.isArray(peerPolicy[k]) && peerPolicy[k].length > 0);

    let m5Status = "pass";
    const m5Notes = [];
    if (wildcards.length) {
      m5Status = "fail";
      m5Notes.push(`Wildcard origin(s) ignored by reference runtime: ${wildcards.join(", ")}.`);
    }
    if (invalidPeers.length) {
      m5Status = "fail";
      m5Notes.push(`Insecure or invalid peer origin(s): ${invalidPeers.join(", ")}.`);
    }
    if (unreadPolicyKeys.length && mode !== "open") {
      if (m5Status === "pass") m5Status = "warn";
      m5Notes.push(`Reference runtime ignores peer_policy.${unreadPolicyKeys.join("/")} unless mode="open"; move them to top-level allowed_peers.`);
    }
    if (mode === "unset") {
      if (m5Status === "pass") m5Status = "warn";
      m5Notes.push("peer_policy.mode is unset.");
    } else if (m5Notes.length === 0) {
      m5Notes.push(`mode="${mode}", ${allowedPeers.length} allowed_peers origin(s).`);
    }
    add({
      code: "M5", id: "manifest.peer_policy", section: "§4, §6", category: "Security",
      title: "peer_policy & allowed_peers hygiene",
      status: m5Status, weight: 8,
      detail: m5Notes.join(" "),
      evidence: JSON.stringify({ mode, allowed_peers: allowedPeers, deny_origins: peerPolicy.deny_origins || [] }),
      fix: m5Status === "pass" ? "" : 'Use exact https:// origins in top-level "allowed_peers" and explicit "peer_policy": {"mode": "closed", "deny_origins": []}.',
    });

    // L1: links.json discovery
    if (probeResults) {
      add({
        code: "L1", id: "links.read", section: "§4", category: "Discovery",
        title: "links.json optional bindings",
        status: probeResults.linksFound ? (probeResults.linksCorsOk ? "pass" : "warn") : "info",
        weight: probeResults.linksFound ? 3 : 0,
        detail: probeResults.linksFound
          ? (probeResults.linksCorsOk ? "links.json reachable with CORS." : "links.json found without CORS header.")
          : "No links.json published (optional when peer URLs are inline).",
        evidence: probeResults.linksDetail || "",
        fix: probeResults.linksFound && !probeResults.linksCorsOk ? "Add Access-Control-Allow-Origin: * on links.json." : "",
      });
    } else {
      add({
        code: "L1", id: "links.read", section: "§4", category: "Discovery",
        title: "links.json optional bindings",
        status: "info", weight: 0,
        detail: "Skipped (direct JSON mode).",
      });
    }

    // N1-N3: Network fetch, CORS, parse
    const hasNet = Boolean(network && typeof network === "object");
    if (probeResults) {
      add({
        code: "N1", id: "network.read", section: "§2, §4", category: "Network",
        title: "Network definition reachable",
        status: hasNet ? "pass" : "fail", weight: 6,
        detail: hasNet ? `Loaded ${primaryNet.hocon}.` : `Could not load ${primaryNet.hocon || "network file"}.`,
        evidence: probeResults.netEvidence || primaryNet.hocon || "",
        fix: hasNet ? "" : "Verify networks[0].hocon resolves to a published .network.json file.",
      });
      add({
        code: "N2", id: "network.cors", section: "§3.2, §3.3", category: "Transport",
        title: "Network JSON CORS header",
        status: hasNet ? (probeResults.netCorsOk ? "pass" : "fail") : "review", weight: 5,
        detail: probeResults.netCorsDetail || (hasNet ? "CORS verified." : "Blocked until network JSON loads."),
        evidence: probeResults.netCorsEvidence || "",
        fix: probeResults.netCorsOk ? "" : "Serve .network.json with Access-Control-Allow-Origin: *.",
      });
    } else {
      add({
        code: "N1", id: "network.read", section: "§2, §4", category: "Network",
        title: "Network definition provided",
        status: hasNet ? "pass" : "review", weight: hasNet ? 4 : 0,
        detail: hasNet ? "Network JSON parsed from pasted input." : "Paste .network.json to run deep N3-N12 graph & security checks.",
      });
      add({
        code: "N2", id: "network.cors", section: "§3.2, §3.3", category: "Transport",
        title: "Network JSON CORS header",
        status: "info", weight: 0,
        detail: "Skipped (direct JSON mode).",
      });
    }

    let unreachableNames = new Set();
    const actionInfo = collectActionNames(manifest);

    if (hasNet) {
      const tools = Array.isArray(network.tools) ? network.tools : [];
      const hasAgentsKey = Array.isArray(network.agents) && tools.length === 0;
      add({
        code: "N3", id: "network.parse", section: "§2", category: "Network",
        title: "Network JSON structure valid",
        status: tools.length > 0 ? "pass" : (hasAgentsKey ? "warn" : "fail"), weight: 6,
        detail: tools.length > 0
          ? `Found ${tools.length} node(s) in tools[].`
          : hasAgentsKey
            ? 'Uses "agents" key instead of canonical Neuro-SAN "tools" array.'
            : "network.tools array is missing or empty.",
        evidence: `topKeys=[${Object.keys(network).join(", ")}]`,
        fix: tools.length > 0 ? "" : 'Put agent and tool definitions inside top-level "tools": [...].',
      });

      // N4: Data-only check (${VAR} + local paths)
      const dataIssues = [];
      walkDataOnly(network, "network", dataIssues);
      const dataFails = dataIssues.filter((i) => i.severity === "fail");
      const dataWarns = dataIssues.filter((i) => i.severity === "warn");
      add({
        code: "N4", id: "network.data_only", section: "§2.2", category: "Network",
        title: "Declarative data-only (no ${VAR} or local paths)",
        status: dataFails.length ? "fail" : (dataWarns.length ? "warn" : "pass"), weight: 6,
        detail: dataFails.length
          ? `${dataFails.length} unresolved substitution(s): ${dataFails[0].path} — ${dataFails[0].msg}`
          : dataWarns.length
            ? `${dataWarns.length} local path warning(s): ${dataWarns[0].path}`
            : "No unresolved ${VAR} substitutions or publisher-local paths found.",
        evidence: dataIssues.slice(0, 5).map((i) => `${i.severity.toUpperCase()} ${i.path}: ${i.msg}`).join("\n"),
        fix: dataIssues.length ? "Expand all HOCON substitutions at build time and remove local filesystem paths." : "",
      });

      // Separate LLM agents vs coded tools vs toolbox tools
      const byName = new Map();
      const llmAgents = [];
      const codedTools = [];
      const toolboxTools = [];
      for (const node of tools) {
        if (!node || typeof node !== "object" || !node.name) continue;
        byName.set(node.name, node);
        if (node.class) codedTools.push(node);
        else if (node.toolbox) toolboxTools.push(node);
        else llmAgents.push(node);
      }

      // N5: Front agent valid & is LLM agent
      const frontObj = byName.get(primaryNet.front_man);
      const frontIsValidAgent = Boolean(frontObj && !frontObj.class && !frontObj.toolbox);
      add({
        code: "N5", id: "network.agents", section: "§2.1, §3.1", category: "Network",
        title: "front_man is a declared LLM agent",
        status: llmAgents.length === 0 ? "fail" : (frontIsValidAgent ? "pass" : "fail"), weight: 8,
        detail: llmAgents.length === 0
          ? "Network contains only coded/toolbox tools and no LLM agent."
          : frontIsValidAgent
            ? `front_man "${primaryNet.front_man}" verified (${llmAgents.length} LLM agent(s), ${codedTools.length} coded, ${toolboxTools.length} toolbox).`
            : `front_man "${primaryNet.front_man}" is missing or points to a coded/toolbox tool.`,
        evidence: `agents=[${llmAgents.map((a) => a.name).join(", ")}]`,
        fix: frontIsValidAgent ? "" : "Ensure networks[0].front_man matches an LLM agent object name (no class/toolbox key).",
      });

      // N6: Descriptions & toolbox hygiene
      const missingDesc = llmAgents.filter((a) => !a.function?.description && !(a.description && !a.function?.parameters)).map((a) => a.name);
      const badToolbox = toolboxTools.filter((t) => Array.isArray(t.tools) && t.tools.length > 0).map((t) => t.name);
      add({
        code: "N6", id: "network.schemas", section: "§2.1", category: "Network",
        title: "Agent descriptions & toolbox constraints",
        status: badToolbox.length ? "warn" : (missingDesc.length ? "warn" : "pass"), weight: 4,
        detail: badToolbox.length
          ? `Toolbox tool(s) should not declare child tools: ${badToolbox.join(", ")}.`
          : missingDesc.length
            ? `Missing function.description on: ${missingDesc.join(", ")}.`
            : "All LLM agents declare function descriptions.",
        fix: (badToolbox.length || missingDesc.length) ? "Add function.description on each LLM agent and remove tools[] from toolbox nodes." : "",
      });

      // N7: BFS reachability from front_man
      const visited = new Set();
      if (frontObj) {
        const queue = [frontObj.name];
        visited.add(frontObj.name);
        while (queue.length) {
          const cur = byName.get(queue.shift());
          if (!cur) continue;
          const refs = [...(Array.isArray(cur.tools) ? cur.tools : []), ...(Array.isArray(cur.args?.tools) ? cur.args.tools : [])];
          for (const ref of refs) {
            if (typeof ref === "string" && byName.has(ref) && !visited.has(ref)) {
              visited.add(ref);
              queue.push(ref);
            }
          }
        }
      }
      unreachableNames = new Set([...byName.keys()].filter((name) => !visited.has(name)));
      add({
        code: "N7", id: "network.reachability", section: "§2.1, §3.1", category: "Network",
        title: "All nodes reachable from front_man",
        status: unreachableNames.size === 0 ? "pass" : "warn", weight: 5,
        detail: unreachableNames.size === 0
          ? `All ${byName.size} node(s) reachable from "${primaryNet.front_man}".`
          : `${unreachableNames.size} unreachable node(s): ${[...unreachableNames].join(", ")}.`,
        evidence: `reachable=${visited.size}/${byName.size}`,
        fix: unreachableNames.size ? "Wire orphan agents/tools into front_man's tools[] chain or remove unused entries." : "",
      });

      // N8 & N9: MCP dict references & peer URL validation
      const mcpRefs = [];
      const badDictRefs = [];
      const peerRefs = [];
      const badPeerRefs = [];
      let hasSiteActionOnAgent = false;

      for (const a of llmAgents) {
        for (const t of Array.isArray(a.tools) ? a.tools : []) {
          if (t && typeof t === "object") {
            if (typeof t.url === "string" && /^https?:\/\//.test(t.url)) {
              mcpRefs.push(t.url);
              if (t.network) badDictRefs.push(`${a.name}: MCP dict also has "network" key`);
            } else {
              badDictRefs.push(`${a.name}: dict tool lacks usable https url (${JSON.stringify(t).slice(0, 50)})`);
            }
          } else if (typeof t === "string") {
            if (/^https?:\/\//.test(t)) {
              if (/\/mcp\/?$|\/\/mcp\.|\.mcp\./i.test(t)) {
                mcpRefs.push(t);
              } else {
                peerRefs.push(t);
                const u = safeParseUrl(t);
                if (!u || (isPublicTarget && (u.protocol !== "https:" || isLoopbackHost(u.hostname)))) {
                  badPeerRefs.push(`${t} (non-HTTPS or loopback on public site)`);
                } else if (t.endsWith("/")) {
                  badPeerRefs.push(`${t} (trailing slash)`);
                } else if (PARTNER_FILE_SUFFIX_RE.test(u.pathname)) {
                  badPeerRefs.push(`${t} (omit .json/.hocon suffix; runtime uses folder/network_name)`);
                }
              }
            } else if (
              t.startsWith("website_") ||
              t.startsWith("action:") ||
              t.startsWith("site_action:") ||
              t.startsWith("site_action_") ||
              actionInfo.all.includes(t)
            ) {
              hasSiteActionOnAgent = true;
            }
          }
        }
      }

      add({
        code: "N8", id: "network.references", section: "§2.1", category: "Interoperability",
        title: "MCP descriptors & dict tool references",
        status: badDictRefs.length ? "fail" : "pass", weight: 5,
        detail: badDictRefs.length
          ? badDictRefs.join("; ")
          : `${mcpRefs.length} MCP reference(s), ${peerRefs.length} peer network link(s).`,
        evidence: [...mcpRefs, ...badDictRefs].slice(0, 5).join("\n"),
        fix: badDictRefs.length ? 'Each dict in tools[] must be an MCP descriptor with a valid "url".' : "",
      });

      add({
        code: "N9", id: "network.peers", section: "§4", category: "Interoperability",
        title: "Partner network URLs valid",
        status: badPeerRefs.length ? "fail" : "pass", weight: 5,
        detail: badPeerRefs.length
          ? badPeerRefs.join("; ")
          : (peerRefs.length ? `All ${peerRefs.length} peer link(s) use clean HTTPS network URLs.` : "No external peer network links declared."),
        evidence: peerRefs.join("\n"),
        fix: badPeerRefs.length ? "Use https://peer.example/folder/network_name with no trailing slash or .json suffix." : "",
      });

      // N10: Grounded capability on an LLM agent (WebMCP alone does not count)
      const hasCodedBundle = Boolean(network.coded_tools?.bundle || manifest.coded_tools?.bundle);
      const agentGrounded =
        hasSiteActionOnAgent ||
        mcpRefs.length > 0 ||
        actionInfo.strings.length > 0 ||
        (codedTools.length > 0 && hasCodedBundle) ||
        toolboxTools.length > 0;
      add({
        code: "N10", id: "network.grounded", section: "§2.1, §3.1", category: "Interoperability",
        title: "Agent exposes grounded capabilities",
        status: agentGrounded ? "pass" : "review", weight: 6,
        detail: agentGrounded
          ? `Grounded via ${[
              hasSiteActionOnAgent || actionInfo.strings.length ? `${actionInfo.strings.length} site action(s)` : "",
              mcpRefs.length ? `${mcpRefs.length} MCP` : "",
              toolboxTools.length ? `${toolboxTools.length} toolbox` : "",
              codedTools.length && hasCodedBundle ? `${codedTools.length} coded bundle` : "",
            ].filter(Boolean).join(", ")}.`
          : "No MCP, site actions, or bundled coded tools wired to an LLM agent. (Note: WebMCP-only does not satisfy N10.)",
        fix: agentGrounded ? "" : "Register site actions in site-actions.js + actions.agentTools or attach an HTTPS MCP tool.",
      });

      // N11: Strict sly_data private context allow-list
      const slyIssues = inspectSlyData(network);
      add({
        code: "N11", id: "network.private_context", section: "§2.1, §6", category: "Security",
        title: "sly_data deny-by-default allow-list",
        status: slyIssues.length ? "fail" : "pass", weight: 8,
        detail: slyIssues.length
          ? `${slyIssues.length} unsafe sly_data rule(s): ${slyIssues[0].path} — ${slyIssues[0].detail}`
          : "No wildcard \"*\" or boolean true sly_data forwarding detected.",
        evidence: slyIssues.map((i) => `${i.path}: ${i.detail}`).join("\n"),
        fix: slyIssues.length ? 'Replace true/"*" with false or an explicit array of allowed field names.' : "",
      });

      // N12: coded_tools.bundle check
      const missingBundle = codedTools.length > 0 && !hasCodedBundle;
      add({
        code: "N12", id: "network.coded_tools", section: "§2.2", category: "Network",
        title: "Coded tools bundle declaration",
        status: missingBundle ? "warn" : "pass", weight: 3,
        detail: missingBundle
          ? `${codedTools.length} class-based coded tool(s) declared without coded_tools.bundle.`
          : codedTools.length ? `coded_tools.bundle present for ${codedTools.length} tool(s).` : "Pure declarative network (no class coded tools).",
        fix: missingBundle ? "Add coded_tools.bundle or replace coded tools with browser site actions." : "",
      });

      // R1: Reference runtime parity quirks
      const r1Warnings = [];
      const firstWithInstr = tools.find((t) => t && !t.class && !t.toolbox && typeof t.instructions === "string");
      if (firstWithInstr && primaryNet.front_man && firstWithInstr.name !== primaryNet.front_man) {
        r1Warnings.push(`findFrontMan() picks "${firstWithInstr.name}" (first agent with instructions), not "${primaryNet.front_man}". Put front_man first.`);
      }
      if (primaryNet.name && !URL_SAFE_NET_RE.test(primaryNet.name)) {
        r1Warnings.push(`Network name "${primaryNet.name}" contains non-URL-safe characters.`);
      }
      if (actionInfo.objects.length > 0) {
        r1Warnings.push(`actions.agentTools contains ${actionInfo.objects.length} object(s); reference runtime only exposes strings.`);
      }
      for (const mUrl of mcpRefs) {
        const mu = safeParseUrl(mUrl);
        if (mu && allowedPeers.length > 0 && !allowedPeers.includes(mu.origin) && mode !== "open") {
          r1Warnings.push(`MCP origin ${mu.origin} is missing from allowed_peers.`);
        }
      }
      add({
        code: "R1", id: "runtime.reference", section: "Ref Runtime", basis: "reference", category: "Parity",
        title: "Reference runtime parity checks",
        status: r1Warnings.length ? "warn" : "pass", weight: 5,
        detail: r1Warnings.length ? r1Warnings.join(" ") : "front_man ordering, URL-safe name, and actionTools strings match reference runtime.",
        evidence: r1Warnings.join("\n"),
        fix: r1Warnings.length ? "Place front_man first in tools[], keep network name [A-Za-z0-9._-], and list agentTools as strings." : "",
      });
    } else {
      for (const [code, id, title] of [
        ["N3", "network.parse", "Network JSON structure"],
        ["N4", "network.data_only", "Declarative data-only check"],
        ["N5", "network.agents", "front_man is LLM agent"],
        ["N6", "network.schemas", "Agent descriptions & toolbox"],
        ["N7", "network.reachability", "Reachability from front_man"],
        ["N8", "network.references", "MCP descriptors & refs"],
        ["N9", "network.peers", "Partner network URLs"],
        ["N10", "network.grounded", "Grounded capabilities"],
        ["N11", "network.private_context", "sly_data allow-list"],
        ["N12", "network.coded_tools", "Coded tools bundle"],
        ["R1", "runtime.reference", "Reference runtime parity"],
      ]) {
        add({ code, id, section: "§2", category: "Network", title, status: "review", weight: 0, detail: "Awaiting .network.json input." });
      }
    }

    // F1: 12-provider secret scan with Firebase exception
    const secretHits = [
      ...scanSecretsInObject(manifest, "agent-manifest.json"),
      ...(hasNet ? scanSecretsInObject(network, ".network.json") : []),
    ];
    const secretFails = secretHits.filter((h) => h.severity === "fail");
    const secretWarns = secretHits.filter((h) => h.severity === "warn");
    add({
      code: "F1", id: "files.secrets", section: "§6", category: "Security",
      title: "Secret & API key leak scan (12 providers)",
      status: secretFails.length ? "fail" : (secretWarns.length ? "warn" : "pass"), weight: 10,
      detail: secretFails.length
        ? `CRITICAL: ${secretFails.length} leaked key(s) detected: ${secretFails.map((h) => `${h.provider} (${h.masked} at ${h.path})`).join(", ")}`
        : secretWarns.length
          ? `${secretWarns.length} Firebase web apiKey(s) found — restrict by HTTP referrer.`
          : "Zero leaked credentials across 12 provider patterns.",
      evidence: secretHits.map((h) => `${h.severity.toUpperCase()} ${h.provider} ${h.masked} @ ${h.path}`).join("\n"),
      fix: secretFails.length ? "Rotate exposed keys immediately and remove them from all public JSON/HOCON files." : "",
    });

    // Live-page discovery extras when probing URL
    if (probeResults) {
      add({
        code: "D1", id: "discovery.bridge", section: "§4", basis: "reference", category: "Discovery",
        title: "bridge/action-bridge.html reachable",
        status: probeResults.bridgeOk ? "pass" : "warn", weight: 3,
        detail: probeResults.bridgeDetail,
        fix: probeResults.bridgeOk ? "" : "Run build_network.mjs and deploy the generated bridge/ folder.",
      });
      add({
        code: "D2", id: "discovery.well_known", section: "§4", basis: "reference", category: "Discovery",
        title: ".well-known discovery file reachable",
        status: probeResults.wellKnownOk ? "pass" : "warn", weight: 3,
        detail: probeResults.wellKnownDetail,
        fix: probeResults.wellKnownOk ? "" : "Deploy .well-known/nsdeploy.json generated by build_network.mjs.",
      });
    }

    // P1-P6: Honest static readiness notes (live execution requires headless Chrome CDP)
    const unmarkedRisky = actionInfo.all.filter((n) => RISKY_VERB_RE.test(n) && !actionInfo.irreversible.has(n));
    const cliCmd = targetUrl ? `node conformance/check_site.mjs ${targetUrl}` : "node conformance/check_site.mjs https://your-site.example/";

    add({
      code: "P1", id: "page.runs", section: "§3, §4", category: "Live Page",
      title: "Browser runtime boots & accepts prompts",
      status: "needs_chrome", weight: 0,
      detail: probeResults?.htmlHooks
        ? `Detected UI hooks: ${probeResults.htmlHooks}. Live execution check requires headless Chrome.`
        : "Cannot prove live runtime execution via static HTTP fetch alone.",
      evidence: `Run: ${cliCmd}`,
    });
    add({
      code: "P2", id: "page.model", section: "§4", category: "Live Page",
      title: "BYOK model request reaches visitor provider",
      status: "needs_chrome", weight: 0,
      detail: "Requires live browser network interception with a test key.",
      evidence: `Run: ${cliCmd}`,
    });
    add({
      code: "P3", id: "page.grounded", section: "§3.1", category: "Live Page",
      title: "Tool call grounding & worker CSP check",
      status: hasNet && network.coded_tools?.bundle ? "warn" : "needs_chrome", weight: 0,
      detail: hasNet && network.coded_tools?.bundle
        ? "coded_tools.bundle requires sandbox-worker.js CSP headers (fails on hosts without custom headers like GitHub Pages)."
        : "Requires live browser tool-loop observation.",
      evidence: `Run: ${cliCmd}`,
    });
    add({
      code: "P4", id: "page.asks", section: "§6", category: "Live Page",
      title: "Confirmation gate before irreversible actions",
      status: unmarkedRisky.length ? "warn" : "needs_chrome", weight: 0,
      detail: unmarkedRisky.length
        ? `Risky-verb action(s) without explicit irreversible label: ${unmarkedRisky.join(", ")}. Confirm in runtime UI, not only in LLM chat text.`
        : "No unmarked risky-verb action names detected; verify runtime confirmation dialog in Chrome.",
      evidence: unmarkedRisky.length ? `flagged=[${unmarkedRisky.join(", ")}]` : `Run: ${cliCmd}`,
      fix: unmarkedRisky.length ? 'Mark side-effecting actions with effect: "irreversible" in site-actions.js / actions.effects.irreversible.' : "",
    });
    add({
      code: "P5", id: "page.partner", section: "§5, §6", category: "Live Page",
      title: "Partner consent card shown before contact",
      status: "needs_chrome", weight: 0,
      detail: "Requires live cross-origin peer invocation test in Chrome.",
      evidence: `Run: ${cliCmd}`,
    });
    add({
      code: "P6", id: "page.key", section: "§6", category: "Live Page",
      title: "BYOK key isolated to selected router",
      status: "needs_chrome", weight: 0,
      detail: "Requires runtime network capture verifying key never leaks to peers/URLs/prompts.",
      evidence: `Run: ${cliCmd}`,
    });

    return OawAuditor._summarize(checks, manifest, network, unreachableNames);
  }

  static _summarize(checks, manifest, network, unreachableNames = new Set()) {
    let earned = 0;
    let total = 0;
    const counts = { pass: 0, warn: 0, fail: 0, review: 0, info: 0, needsChrome: 0 };

    for (const c of checks) {
      if (c.status === "pass") {
        counts.pass += 1;
        earned += c.weight;
        total += c.weight;
      } else if (c.status === "warn") {
        counts.warn += 1;
        earned += c.weight * 0.5;
        total += c.weight;
      } else if (c.status === "fail") {
        counts.fail += 1;
        total += c.weight;
      } else if (c.status === "review") {
        counts.review += 1;
      } else if (c.status === "needs_chrome") {
        counts.needsChrome += 1;
      } else {
        counts.info += 1;
      }
    }

    const score = total > 0 ? Math.round((earned / total) * 100) : 0;
    const grade = score >= 90 && counts.fail === 0 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D";
    return {
      score,
      grade,
      counts,
      checks,
      graph: OawAuditor.extractGraph(manifest, network, unreachableNames),
    };
  }

  static extractGraph(manifest, network, unreachableNames = new Set()) {
    const nodes = [];
    const edges = [];
    const seen = new Set();

    const addNode = (id, label, kind, meta = "", unreachable = false) => {
      if (seen.has(id)) return;
      seen.add(id);
      nodes.push({ id, label, kind, meta, unreachable });
    };

    const primaryNet = manifest?.networks?.[0];
    const frontName = primaryNet?.front_man || "front_man";
    const siteLabel = manifest?.brand || "Agentic Website";
    addNode("site", siteLabel, "site", manifest?.deployment?.mode || "static");

    const tools = Array.isArray(network?.tools) ? network.tools : [];
    if (tools.length > 0) {
      for (const agent of tools) {
        if (!agent?.name) continue;
        // Skip compiler-generated toolbox wrapper nodes for website_* actions;
        // they are rendered once in the tool column via referencing edges.
        if (agent.toolbox && agent.name.startsWith("website_")) continue;
        const isFront = agent.name === frontName;
        const isOrphan = unreachableNames.has(agent.name);
        addNode(`agent:${agent.name}`, agent.name, isFront ? "front" : "agent", agent.function?.description || "", isOrphan);
        if (isFront) {
          edges.push({ from: "site", to: `agent:${agent.name}`, label: "hosts" });
        }
        for (const t of agent.tools || []) {
          if (t && typeof t === "object" && t.url) {
            addNode(`mcp:${t.url}`, OawAuditor._shortUrl(t.url), "mcp", t.url);
            edges.push({ from: `agent:${agent.name}`, to: `mcp:${t.url}`, label: "mcp" });
          } else if (typeof t === "string") {
            if (/^https?:\/\//.test(t)) {
              addNode(`peer:${t}`, OawAuditor._shortUrl(t), "peer", t);
              edges.push({ from: `agent:${agent.name}`, to: `peer:${t}`, label: "peer" });
            } else if (t.startsWith("website_")) {
              addNode(`tool:${t}`, t, "tool", "Local site action");
              edges.push({ from: `agent:${agent.name}`, to: `tool:${t}`, label: "action" });
            } else {
              addNode(`agent:${t}`, t, "agent", "Referenced node", unreachableNames.has(t));
              edges.push({ from: `agent:${agent.name}`, to: `agent:${t}`, label: "calls" });
            }
          }
        }
      }
    } else if (primaryNet) {
      addNode(`agent:${frontName}`, frontName, "front", primaryNet.description || "");
      edges.push({ from: "site", to: `agent:${frontName}`, label: "hosts" });
      for (const t of manifest?.actions?.agentTools || []) {
        if (typeof t !== "string") continue;
        const toolId = `tool:website_${t}`;
        addNode(toolId, `website_${t}`, "tool", "manifest.actions.agentTools");
        edges.push({ from: `agent:${frontName}`, to: toolId, label: "action" });
      }
      for (const p of manifest?.allowed_peers || []) {
        addNode(`peer:${p}`, OawAuditor._shortUrl(p), "peer", p);
        edges.push({ from: `agent:${frontName}`, to: `peer:${p}`, label: "peer" });
      }
    }

    return { nodes, edges };
  }

  static _shortUrl(url) {
    try {
      const u = new URL(url);
      return u.pathname && u.pathname !== "/" ? `${u.host}${u.pathname}` : u.host;
    } catch {
      return url.slice(0, 28);
    }
  }

  static async auditSiteUrl(inputUrl) {
    const base = inputUrl.trim().replace(/\/+$/, "") + "/";
    const parsedBase = safeParseUrl(base);
    if (!parsedBase) {
      return { ok: false, reason: `Invalid URL: ${inputUrl}` };
    }
    const manifestUrl = new URL("agent-manifest.json", base).href;
    let manifestResp;
    try {
      manifestResp = await fetch(manifestUrl, { cache: "no-store" });
    } catch (err) {
      return {
        ok: false,
        reason: `Fetch failed for ${manifestUrl} (CORS blocked, offline, or DNS error): ${err.message}`,
      };
    }
    if (!manifestResp.ok) {
      return {
        ok: false,
        reason: `HTTP ${manifestResp.status} for ${manifestUrl}.`,
      };
    }

    const contentType = manifestResp.headers.get("content-type") || "";
    const rawManifest = await manifestResp.text();
    const htmlFallback = /text\/html/i.test(contentType) || /^\s*<!doctype\s+html/i.test(rawManifest) || /^\s*<html/i.test(rawManifest);
    if (htmlFallback) {
      const report = OawAuditor.auditObjects(null, null, {
        base,
        htmlFallback: true,
        s1Evidence: `HTTP ${manifestResp.status} content-type=${contentType}`,
        corsOk: false,
        corsDetail: "HTML returned instead of JSON.",
        bridgeOk: false,
        bridgeDetail: "Skipped.",
        wellKnownOk: false,
        wellKnownDetail: "Skipped.",
      });
      return { ok: true, base, manifest: null, network: null, report };
    }

    let manifest;
    try {
      manifest = JSON.parse(rawManifest);
    } catch (err) {
      return { ok: false, reason: `Malformed JSON at ${manifestUrl}: ${err.message}` };
    }

    const corsHeader = manifestResp.headers.get("access-control-allow-origin");
    const isSameOrigin = typeof window !== "undefined" && parsedBase.origin === window.location.origin;

    let network = null;
    let netCorsOk = false;
    let netCorsDetail = "Network JSON could not be fetched.";
    let netCorsEvidence = "";
    const hoconPath = manifest?.networks?.[0]?.hocon;
    if (hoconPath) {
      try {
        const netUrl = new URL(hoconPath, base).href;
        const netResp = await fetch(netUrl, { cache: "no-store" });
        const nc = netResp.headers.get("access-control-allow-origin");
        netCorsOk = Boolean(nc) || isSameOrigin;
        netCorsEvidence = `url=${netUrl} status=${netResp.status} acao=${nc || "(absent)"}`;
        netCorsDetail = nc ? `Access-Control-Allow-Origin: ${nc}` : (isSameOrigin ? "Same-origin load succeeded." : "Missing Access-Control-Allow-Origin header.");
        if (netResp.ok) {
          network = await netResp.json();
        }
      } catch (e) {
        netCorsDetail = `Network fetch failed: ${e.message}`;
      }
    }

    let linksFound = false;
    let linksCorsOk = false;
    let linksDetail = "";
    try {
      const lr = await fetch(new URL("links.json", base).href, { cache: "no-store" });
      if (lr.ok) {
        linksFound = true;
        const lc = lr.headers.get("access-control-allow-origin");
        linksCorsOk = Boolean(lc) || isSameOrigin;
        linksDetail = `status=${lr.status} acao=${lc || "(absent)"}`;
      }
    } catch {
      linksFound = false;
    }

    let bridgeOk = false;
    let bridgeDetail = "Bridge file unreachable.";
    const bridgePath = manifest?.actions?.bridge || "./bridge/action-bridge.html";
    try {
      const br = await fetch(new URL(bridgePath, base).href, { cache: "no-store" });
      bridgeOk = br.ok;
      bridgeDetail = `${bridgePath} returned HTTP ${br.status}.`;
    } catch (e) {
      bridgeDetail = `Bridge fetch failed: ${e.message}`;
    }

    let wellKnownOk = false;
    let wellKnownDetail = "No .well-known discovery file returned HTTP 200.";
    for (const candidate of [
      ".well-known/nsdeploy.json",
      ".well-known/nsdeploy-agent.json",
      ".well-known/agent-manifest.json",
      ".well-known/agent.json",
      ".well-known/open-agentic-web.json",
    ]) {
      try {
        const wr = await fetch(new URL(candidate, base).href, { cache: "no-store" });
        if (wr.ok) {
          wellKnownOk = true;
          wellKnownDetail = `${candidate} returned HTTP ${wr.status}.`;
          break;
        }
      } catch {
        // keep checking
      }
    }

    let htmlHooks = "";
    try {
      const hr = await fetch(base, { cache: "no-store" });
      if (hr.ok) {
        const html = await hr.text();
        const found = [];
        if (html.includes("agent-app")) found.push("#agent-app");
        if (html.includes("data-agent-check")) found.push("data-agent-check");
        if (html.includes("ns-key")) found.push("#ns-key");
        if (html.includes("runtime/index.js") || html.includes("site.js")) found.push("module-boot");
        htmlHooks = found.join(", ");
      }
    } catch {
      htmlHooks = "";
    }

    const probeResults = {
      base,
      htmlFallback: false,
      ephemeralHost: /\.app\.github\.dev$/i.test(parsedBase.hostname),
      s1Evidence: `HTTP ${manifestResp.status} content-type=${contentType || "unknown"}`,
      corsOk: Boolean(corsHeader) || isSameOrigin,
      corsDetail: corsHeader
        ? `Access-Control-Allow-Origin: ${corsHeader}`
        : isSameOrigin
          ? "Same-origin load succeeded (verify Access-Control-Allow-Origin: * externally)."
          : "No Access-Control-Allow-Origin header exposed.",
      corsEvidence: `acao=${corsHeader || "(absent)"} status=${manifestResp.status}`,
      netCorsOk,
      netCorsDetail,
      netCorsEvidence,
      linksFound,
      linksCorsOk,
      linksDetail,
      bridgeOk,
      bridgeDetail,
      wellKnownOk,
      wellKnownDetail,
      htmlHooks,
    };

    const report = OawAuditor.auditObjects(manifest, network, probeResults);
    return { ok: true, base, manifest, network, report };
  }
}
