// Core interactive logic shared by the UI and site-actions.js.
import { OawAuditor } from "./auditor.js?v=3";
import { STARTER_PRESETS, generateStarterBundle } from "./generator.js?v=3";

export class LabApp {
  constructor() {
    this.lastReport = null;
    this.lastManifest = null;
    this.lastNetwork = null;
    this.lastTarget = "self";
    this.generatorInput = { ...STARTER_PRESETS.devtools };
    this.onChange = null;
  }

  setChangeListener(fn) {
    this.onChange = fn;
  }

  _notify() {
    if (typeof this.onChange === "function") this.onChange(this.getState());
  }

  getState() {
    return {
      target: this.lastTarget,
      score: this.lastReport?.score ?? null,
      grade: this.lastReport?.grade ?? null,
      counts: this.lastReport?.counts ?? null,
      checks: this.lastReport?.checks ?? [],
      graphStats: {
        nodes: this.lastReport?.graph?.nodes?.length ?? 0,
        edges: this.lastReport?.graph?.edges?.length ?? 0,
      },
      generator: { ...this.generatorInput },
      manifestBrand: this.lastManifest?.brand ?? null,
    };
  }

  async auditSelf() {
    const base = new URL("./", import.meta.url).href;
    const res = await OawAuditor.auditSiteUrl(base);
    if (!res.ok) return res;
    this.lastTarget = base;
    this.lastManifest = res.manifest;
    this.lastNetwork = res.network;
    this.lastReport = res.report;
    this._notify();
    return { ok: true, target: base, report: res.report };
  }

  async auditUrl(url) {
    const res = await OawAuditor.auditSiteUrl(url);
    if (!res.ok) return res;
    this.lastTarget = res.base;
    this.lastManifest = res.manifest;
    this.lastNetwork = res.network;
    this.lastReport = res.report;
    this._notify();
    return { ok: true, target: res.base, report: res.report };
  }

  auditManifestText(manifestText, networkText = "") {
    let manifest;
    try {
      manifest = JSON.parse(manifestText);
    } catch (err) {
      return { ok: false, reason: `Invalid agent-manifest.json: ${err.message}` };
    }
    let network = null;
    if (networkText && networkText.trim()) {
      try {
        network = JSON.parse(networkText);
      } catch (err) {
        return { ok: false, reason: `Invalid .network.json: ${err.message}` };
      }
    }
    this.lastTarget = "pasted JSON";
    this.lastManifest = manifest;
    this.lastNetwork = network;
    this.lastReport = OawAuditor.auditObjects(manifest, network, null);
    this._notify();
    return { ok: true, target: "pasted JSON", report: this.lastReport };
  }

  applyStarterConfig(partial) {
    this.generatorInput = { ...this.generatorInput, ...partial };
    const bundle = generateStarterBundle(this.generatorInput);
    this._notify();
    return { ok: true, config: this.generatorInput, files: [bundle.filenameManifest, bundle.filenameHocon, bundle.filenameActions] };
  }

  getBundle() {
    return generateStarterBundle(this.generatorInput);
  }
}

export const App = new LabApp();
