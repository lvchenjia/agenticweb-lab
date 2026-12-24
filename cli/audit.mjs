#!/usr/bin/env node
// agenticweb-lab CLI — MVP Profile 0.3 static auditor (S1-R1 + P1-P6 readiness)
// Usage: node cli/audit.mjs <folder-or-url> [--min-score 90] [--json]
import fs from "node:fs";
import path from "node:path";
import { OawAuditor } from "../auditor.js";

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--")) || ".";
const asJson = args.includes("--json");
const minIdx = args.indexOf("--min-score");
const minScore = minIdx >= 0 ? Number(args[minIdx + 1] || 0) : 0;

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function main() {
  let report;
  let label = target;

  if (/^https?:\/\//.test(target)) {
    const res = await OawAuditor.auditSiteUrl(target);
    if (!res.ok) {
      console.error(`ERROR: ${res.reason}`);
      process.exit(2);
    }
    report = res.report;
    label = res.base;
  } else {
    const dir = path.resolve(target);
    const manifestPath = path.join(dir, "agent-manifest.json");
    if (!fs.existsSync(manifestPath)) {
      console.error(`ERROR: agent-manifest.json not found in ${dir}`);
      process.exit(2);
    }
    const manifest = readJsonIfExists(manifestPath);
    const hoconRef = manifest?.networks?.[0]?.hocon;
    let network = null;
    if (hoconRef && hoconRef.endsWith(".json")) {
      network = readJsonIfExists(path.resolve(dir, hoconRef));
    }
    const bridgePath = path.resolve(dir, manifest?.actions?.bridge || "./bridge/action-bridge.html");
    const wellKnownCandidates = [
      ".well-known/nsdeploy.json",
      ".well-known/nsdeploy-agent.json",
      ".well-known/agent-manifest.json",
    ];
    const foundWk = wellKnownCandidates.find((c) => fs.existsSync(path.join(dir, c)));
    const linksExists = fs.existsSync(path.join(dir, "links.json"));
    const probeResults = {
      base: "http://127.0.0.1/",
      htmlFallback: false,
      ephemeralHost: false,
      s1Evidence: "Local filesystem audit",
      corsOk: true,
      corsDetail: "Local filesystem audit (verify Access-Control-Allow-Origin: * on host).",
      netCorsOk: true,
      netCorsDetail: "Local filesystem audit (verify Access-Control-Allow-Origin: * on host).",
      linksFound: linksExists,
      linksCorsOk: true,
      bridgeOk: fs.existsSync(bridgePath),
      bridgeDetail: fs.existsSync(bridgePath) ? `Found ${path.relative(dir, bridgePath)}.` : "Missing bridge/action-bridge.html.",
      wellKnownOk: Boolean(foundWk),
      wellKnownDetail: foundWk ? `Found ${foundWk}.` : "Missing .well-known/ discovery file.",
    };
    report = OawAuditor.auditObjects(manifest, network, probeResults);
    label = dir;
  }

  if (asJson) {
    console.log(JSON.stringify({ target: label, ...report }, null, 2));
  } else {
    console.log(`\nagenticweb-lab audit — ${label}`);
    console.log(`Score: ${report.score}/100 (Grade ${report.grade}) | pass=${report.counts.pass} warn=${report.counts.warn} fail=${report.counts.fail} chrome=${report.counts.needsChrome ?? 0}\n`);
    for (const c of report.checks) {
      const tag = c.status === "needs_chrome" ? "CHROME" : c.status.toUpperCase();
      console.log(`  [${tag.padEnd(6)}] ${c.code.padEnd(3)} ${c.id.padEnd(24)} ${c.detail}`);
      if (c.fix) {
        console.log(`           Fix: ${c.fix}`);
      }
    }
    console.log("");
  }

  if (report.counts.fail > 0 || report.score < minScore) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
