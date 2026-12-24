// Exposes AgenticWeb Lab's tools to the browser-native Open Agentic Web runtime.
import { App } from "./script.js?v=3";

export class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_lab_state",
      description: "Read the latest Open Agentic Web audit score, checks, network graph counts, and starter generator settings currently shown on AgenticWeb Lab.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.getState(),
    });

    actions.register({
      name: "audit_manifest_json",
      description: "Audit a pasted agent-manifest.json (and optional .network.json) string and update the page's conformance score and network graph.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["manifest_json"],
        properties: {
          manifest_json: { type: "string", description: "Raw JSON string of agent-manifest.json." },
          network_json: { type: "string", description: "Optional raw JSON string of .network.json." },
        },
      },
      execute: (args) => App.auditManifestText(args.manifest_json, args.network_json || ""),
    });

    actions.register({
      name: "audit_site_url",
      description: "Fetch and audit a publicly accessible, CORS-enabled Open Agentic Website URL in the browser and update the audit dashboard and graph.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["url"],
        properties: {
          url: { type: "string", description: "Base URL of the Open Agentic Website (folder containing agent-manifest.json)." },
        },
      },
      execute: (args) => App.auditUrl(args.url),
    });

    actions.register({
      name: "apply_starter_config",
      description: "Populate the Starter Generator form on the page so the developer can copy or download agent-manifest.json, .hocon, and site-actions.js.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          brand: { type: "string" },
          network: { type: "string" },
          front_man: { type: "string" },
          description: { type: "string" },
          tools: { type: "string", description: "Comma-separated local action names, e.g. get_menu, add_to_cart." },
          peers: { type: "string", description: "Comma-separated allowed https:// peer origins." },
          primary: { type: "string", description: "Hex color like #0f766e." },
        },
      },
      execute: (args) => App.applyStarterConfig(args),
    });
  }
}

export const registerActions = SiteActions.registerActions;
export default SiteActions;
