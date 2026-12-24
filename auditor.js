// Browser-native Open Agentic Web conformance auditor.
// Zero backend: runs pure static validation and optional CORS-aware HTTP probes.

export class OawAuditor {
  /**
   * Audit a parsed agent-manifest.json object and optional network JSON.
   */
  static auditObjects(manifest, network = null, probeResults = null) {
    const checks = [];
    const add = (id, category, title, status, weight, detail, fix = "") => {
      checks.push({ id, category, title, status, weight, detail, fix });
    };

    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
      add("manifest_json", "Manifest", "Valid JSON object", "fail", 20, "Manifest is not a JSON object.", "Provide a root JSON object with brand, networks, and deployment.");
      return OawAuditor._summarize(checks, null, null);
    }
    add("manifest_json", "Manifest", "Valid JSON object", "pass", 10, "agent-manifest.json parsed cleanly.");

    // Core identity fields
    const hasBrand = typeof manifest.brand === "string" && manifest.brand.trim().length > 0;
    add(
      "brand",
      "Manifest",
      "Brand name defined",
      hasBrand ? "pass" : "warn",
      5,
      hasBrand ? `Brand set to "${manifest.brand}".` : "Missing brand field.",
      'Add `"brand": "Your Site Assistant"`.'
    );

    const networks = Array.isArray(manifest.networks) ? manifest.networks : [];
    const hasNetworks = networks.length > 0;
    add(
      "networks",
      "Manifest",
      "At least one network declared",
      hasNetworks ? "pass" : "fail",
      15,
      hasNetworks ? `Found ${networks.length} network(s).` : "networks array is missing or empty.",
      'Declare at least one entry in "networks" with name, front_man, and hocon.'
    );

    const primaryNet = networks[0] || {};
    const hasFrontMan = typeof primaryNet.front_man === "string" && primaryNet.front_man.trim().length > 0;
    add(
      "front_man",
      "Manifest",
      "Primary front_man agent declared",
      hasFrontMan ? "pass" : "fail",
      10,
      hasFrontMan ? `Front-man agent: "${primaryNet.front_man}".` : "Primary network lacks front_man.",
      'Set "front_man" to the entry agent name inside your .network.json tools list.'
    );

    const hoconRef = typeof primaryNet.hocon === "string" ? primaryNet.hocon : "";
    const pointsToNetworkJson = hoconRef.endsWith(".network.json") || hoconRef.endsWith(".json") || hoconRef.endsWith(".hocon");
    add(
      "hocon_ref",
      "Manifest",
      "Network config path valid",
      pointsToNetworkJson ? "pass" : "fail",
      8,
      pointsToNetworkJson ? `Config path: ${hoconRef}` : "Missing or invalid networks[0].hocon path.",
      'Point "hocon" to "./<network_name>.network.json".'
    );

    // LLM router / BYOK principle
    const router = manifest.llm_router || {};
    const deployment = manifest.deployment || {};
    const hasRouterUrl = typeof router.base_url === "string" && /^https?:\/\//.test(router.base_url);
    add(
      "llm_router",
      "Openness",
      "Visitor-controlled LLM router configured",
      hasRouterUrl ? "pass" : "warn",
      8,
      hasRouterUrl ? `Default router: ${router.base_url}` : "No llm_router.base_url configured.",
      'Add `"llm_router": { "base_url": "https://api.otari.ai/api/v1", "mock": false, "byok_router": "https://api.otari.ai/api/v1" }`.'
    );

    const isDirectByok = deployment.direct_byok === true;
    add(
      "byok",
      "Openness",
      "Direct BYOK enabled (host pays $0)",
      isDirectByok ? "pass" : "warn",
      6,
      isDirectByok ? "Visitors bring their own provider keys." : "deployment.direct_byok is not true.",
      'Set `"deployment": { "mode": "static", "self_contained_runtime": true, "direct_byok": true }`.'
    );

    // Security & peer policy
    const peerPolicy = manifest.peer_policy || {};
    const policyMode = peerPolicy.mode || "unset";
    const allowedPeers = Array.isArray(manifest.allowed_peers) ? manifest.allowed_peers : [];
    const safePolicy = policyMode === "closed" || (policyMode === "open" && Array.isArray(peerPolicy.deny_origins));
    add(
      "peer_policy",
      "Security",
      "Explicit peer_policy configured",
      safePolicy ? "pass" : "warn",
      8,
      policyMode === "closed"
        ? `Closed peer policy (${allowedPeers.length} allowed peer origin(s)).`
        : policyMode === "open"
          ? "Open peer policy enabled — ensure consent cards are active."
          : "peer_policy.mode is unset.",
      'Set `"peer_policy": { "mode": "closed", "deny_origins": [] }` and list trusted origins in "allowed_peers".'
    );

    const badPeers = allowedPeers.filter((p) => {
      try {
        const u = new URL(p);
        return u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1" && u.hostname !== "[::1]";
      } catch {
        return true;
      }
    });
    add(
      "peer_origins",
      "Security",
      "Allowed peer origins use valid HTTPS/local URLs",
      badPeers.length === 0 ? "pass" : "fail",
      6,
      badPeers.length === 0 ? `All ${allowedPeers.length} peer origin(s) are valid.` : `Invalid/insecure peer origin(s): ${badPeers.join(", ")}`,
      "Use exact https:// origins in allowed_peers (no paths or insecure http:// in production)."
    );

    // Actions & bridge
    const actions = manifest.actions || {};
    const hasActionsModule = typeof actions.module === "string" && actions.module.length > 0;
    const agentTools = Array.isArray(actions.agentTools) ? actions.agentTools : [];
    add(
      "actions",
      "Interoperability",
      "Site actions module & agentTools declared",
      hasActionsModule && agentTools.length > 0 ? "pass" : "warn",
      6,
      hasActionsModule
        ? `${actions.module} exposing ${agentTools.length} tool(s).`
        : "No actions.module declared (chat-only site).",
      'Add `"actions": { "version": 1, "module": "./site-actions.js", "bridge": "./bridge/action-bridge.html", "agentTools": [...] }`.'
    );

    const hasBridge = typeof actions.bridge === "string" && actions.bridge.length > 0;
    add(
      "bridge",
      "Interoperability",
      "Cross-origin action bridge declared",
      hasBridge ? "pass" : "warn",
      5,
      hasBridge ? `Bridge page: ${actions.bridge}` : "No actions.bridge specified.",
      'Run build_network.mjs to generate "./bridge/action-bridge.html".'
    );

    // Linking export check
    const exportsList = manifest.linking && Array.isArray(manifest.linking.exports) ? manifest.linking.exports : [];
    add(
      "linking",
      "Discovery",
      "Linking export metadata present",
      exportsList.length > 0 ? "pass" : "warn",
      5,
      exportsList.length > 0 ? `Exports ${exportsList.length} discoverable network(s).` : "No linking.exports entry found.",
      "Include linking.protocol = 'nsdeploy-link/v1' and exports array."
    );

    // Optional network.json deep inspection
    if (network && typeof network === "object") {
      const tools = Array.isArray(network.tools) ? network.tools : [];
      const names = new Set(tools.map((t) => t && t.name).filter(Boolean));
      const frontPresent = primaryNet.front_man ? names.has(primaryNet.front_man) : tools.length > 0;
      add(
        "network_front_man",
        "Network Graph",
        "Front-man agent exists in .network.json",
        frontPresent ? "pass" : "fail",
        8,
        frontPresent
          ? `Found "${primaryNet.front_man || tools[0]?.name}" among ${tools.length} agent(s).`
          : `front_man "${primaryNet.front_man}" not found in network.tools.`,
        "Ensure front_man name matches an agent object name in .network.json."
      );

      const hasModel = Boolean(network.llm_config && network.llm_config.model_name);
      add(
        "network_model",
        "Network Graph",
        "Default llm_config.model_name specified",
        hasModel ? "pass" : "warn",
        4,
        hasModel ? `Default model: ${network.llm_config.model_name}` : "No llm_config.model_name set.",
        'Add `"llm_config": { "model_name": "alibaba/qwen3.8-flash" }` to your HOCON/network JSON.'
      );
    }

    // Optional live HTTP probes
    if (probeResults) {
      add(
        "probe_cors",
        "Live Probe",
        "CORS header allows cross-origin discovery",
        probeResults.corsOk ? "pass" : "warn",
        6,
        probeResults.corsDetail,
        "Send Access-Control-Allow-Origin: * on agent-manifest.json, .network.json, and .well-known/ files."
      );
      add(
        "probe_bridge",
        "Live Probe",
        "bridge/action-bridge.html reachable",
        probeResults.bridgeOk ? "pass" : "warn",
        4,
        probeResults.bridgeDetail,
        "Deploy the bridge/ directory generated by build_network.mjs."
      );
      add(
        "probe_well_known",
        "Live Probe",
        ".well-known discovery file reachable",
        probeResults.wellKnownOk ? "pass" : "warn",
        4,
        probeResults.wellKnownDetail,
        "Deploy .well-known/ files generated by build_network.mjs."
      );
    }

    return OawAuditor._summarize(checks, manifest, network);
  }

  static _summarize(checks, manifest, network) {
    let earned = 0;
    let total = 0;
    let pass = 0;
    let warn = 0;
    let fail = 0;

    for (const c of checks) {
      total += c.weight;
      if (c.status === "pass") {
        earned += c.weight;
        pass += 1;
      } else if (c.status === "warn") {
        earned += c.weight * 0.5;
        warn += 1;
      } else {
        fail += 1;
      }
    }

    const score = total > 0 ? Math.round((earned / total) * 100) : 0;
    const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D";
    return {
      score,
      grade,
      counts: { pass, warn, fail },
      checks,
      graph: OawAuditor.extractGraph(manifest, network),
    };
  }

  static extractGraph(manifest, network) {
    const nodes = [];
    const edges = [];
    const seen = new Set();

    const addNode = (id, label, kind, meta = "") => {
      if (seen.has(id)) return;
      seen.add(id);
      nodes.push({ id, label, kind, meta });
    };

    const primaryNet = manifest?.networks?.[0];
    const frontName = primaryNet?.front_man || "front_man";
    const siteLabel = manifest?.brand || "Agentic Website";
    addNode("site", siteLabel, "site", manifest?.deployment?.mode || "static");

    const tools = Array.isArray(network?.tools) ? network.tools : [];
    if (tools.length > 0) {
      for (const agent of tools) {
        const isFront = agent.name === frontName;
        addNode(`agent:${agent.name}`, agent.name, isFront ? "front" : "agent", agent.function?.description || "");
        if (isFront) {
          edges.push({ from: "site", to: `agent:${agent.name}`, label: "hosts" });
        }
        for (const t of agent.tools || []) {
          if (typeof t !== "string") continue;
          if (/^https?:\/\//.test(t)) {
            addNode(`peer:${t}`, OawAuditor._shortUrl(t), "peer", t);
            edges.push({ from: `agent:${agent.name}`, to: `peer:${t}`, label: "peer call" });
          } else if (t.startsWith("website_")) {
            addNode(`tool:${t}`, t, "tool", "Browser-local site action");
            edges.push({ from: `agent:${agent.name}`, to: `tool:${t}`, label: "action" });
          } else {
            addNode(`agent:${t}`, t, "agent", "Sub-agent / tool");
            edges.push({ from: `agent:${agent.name}`, to: `agent:${t}`, label: "delegates" });
          }
        }
      }
    } else if (primaryNet) {
      addNode(`agent:${frontName}`, frontName, "front", primaryNet.description || "");
      edges.push({ from: "site", to: `agent:${frontName}`, label: "hosts" });
      for (const t of manifest?.actions?.agentTools || []) {
        const toolId = `tool:website_${t}`;
        addNode(toolId, `website_${t}`, "tool", "Declared in manifest.actions.agentTools");
        edges.push({ from: `agent:${frontName}`, to: toolId, label: "action" });
      }
      for (const p of manifest?.allowed_peers || []) {
        addNode(`peer:${p}`, OawAuditor._shortUrl(p), "peer", p);
        edges.push({ from: `agent:${frontName}`, to: `peer:${p}`, label: "allowed peer" });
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

  /**
   * Fetch and audit a live Open Agentic Website URL from the browser.
   */
  static async auditSiteUrl(inputUrl) {
    const base = inputUrl.trim().replace(/\/+$/, "") + "/";
    const manifestUrl = new URL("agent-manifest.json", base).href;
    let manifestResp;
    try {
      manifestResp = await fetch(manifestUrl, { cache: "no-store" });
    } catch (err) {
      return {
        ok: false,
        reason: `Could not fetch ${manifestUrl} from the browser (likely CORS blocked, offline, or invalid URL): ${err.message}`,
      };
    }
    if (!manifestResp.ok) {
      return {
        ok: false,
        reason: `Server responded with HTTP ${manifestResp.status} for ${manifestUrl}.`,
      };
    }

    const corsHeader = manifestResp.headers.get("access-control-allow-origin");
    const manifest = await manifestResp.json();

    let network = null;
    const hoconPath = manifest?.networks?.[0]?.hocon;
    if (hoconPath) {
      try {
        const netResp = await fetch(new URL(hoconPath, base).href, { cache: "no-store" });
        if (netResp.ok) {
          network = await netResp.json();
        }
      } catch {
        // Leave network null; auditor will report what it saw.
      }
    }

    let bridgeOk = false;
    let bridgeDetail = "Bridge file could not be fetched.";
    const bridgePath = manifest?.actions?.bridge || "./bridge/action-bridge.html";
    try {
      const br = await fetch(new URL(bridgePath, base).href, { cache: "no-store" });
      bridgeOk = br.ok;
      bridgeDetail = br.ok ? `${bridgePath} returned HTTP ${br.status}.` : `${bridgePath} returned HTTP ${br.status}.`;
    } catch (e) {
      bridgeDetail = `Bridge fetch failed: ${e.message}`;
    }

    let wellKnownOk = false;
    let wellKnownDetail = ".well-known discovery file not found.";
    for (const candidate of [".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json", ".well-known/agent-manifest.json", ".well-known/agent.json", ".well-known/open-agentic-web.json"]) {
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

    const isSameOrigin = typeof window !== "undefined" && new URL(base).origin === window.location.origin;
    const probeResults = {
      corsOk: Boolean(corsHeader) || isSameOrigin,
      corsDetail: corsHeader
        ? `Access-Control-Allow-Origin: ${corsHeader}`
        : isSameOrigin
          ? "Same-origin load succeeded (verify Access-Control-Allow-Origin: * for external callers)."
          : "No Access-Control-Allow-Origin header exposed.",
      bridgeOk,
      bridgeDetail,
      wellKnownOk,
      wellKnownDetail,
    };

    const report = OawAuditor.auditObjects(manifest, network, probeResults);
    return { ok: true, base, manifest, network, report };
  }
}
