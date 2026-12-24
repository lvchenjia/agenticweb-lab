#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "Serving AgenticWeb Lab with CORS headers at http://127.0.0.1:8085/"
if [ -f "../oaw-entry-ref/skills/agentify-website/scripts/serve_site.mjs" ]; then
  exec node ../oaw-entry-ref/skills/agentify-website/scripts/serve_site.mjs . --host 127.0.0.1 --port 8085
else
  exec python3 -m http.server 8085 --bind 127.0.0.1
fi
