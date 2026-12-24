#!/usr/bin/env node
// AgenticWeb Lab CLI Auditor — run in terminal or GitHub Actions CI.
// Usage: node cli/audit.mjs <folder-or-url> [--min-score 80] [--json]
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
    const probeResults = {
      corsOk: true,
      corsDetail: "Local filesystem audit (verify Access-Control-Allow-Origin: * on your host).",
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
    console.log(`\nAgenticWeb Lab Audit — ${label}`);
    console.log(`Score: ${report.score}/100 (Grade ${report.grade}) | Pass: ${report.counts.pass} | Warn: ${report.counts.warn} | Fail: ${report.counts.fail}\n`);
    for (const c of report.checks) {
      const tag = c.status === "pass" ? "PASS" : c.status === "warn" ? "WARN" : "FAIL";
      console.log(`  [${tag}] ${c.category} · ${c.title} — ${c.detail}`);
      if (c.status !== "pass" && c.fix) {
        console.log(`         Fix: ${c.fix}`);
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
