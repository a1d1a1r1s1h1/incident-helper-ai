#!/usr/bin/env node
/**
 * Verifies that the production build ships no server-only IncidentGPT code to the
 * browser. Run it after `bun run build`:
 *
 *     node scripts/check-bundle.mjs
 *
 * Why it exists: the backend client holds the service token, and the recorded
 * fixtures are sample data. A server function written the wrong way (a dynamic
 * import in a top-level helper instead of inside the handler body) makes the build
 * emit them as a browser-downloadable chunk. Reading the source is not enough to be
 * sure, so this looks at what was actually built.
 *
 * It looks for CODE that uses the secrets/config (property access such as
 * `.INCIDENTGPT_API_TOKEN`, the client's error class, a fixture marker), not for the
 * variable names, which legitimately appear in help text shown to operators.
 *
 * Exit codes: 0 clean, 1 a leak was found, 2 there is no build to check.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN = [
  [/\.INCIDENTGPT_API_TOKEN\b/, "reads the backend service token"],
  [/\.INCIDENTGPT_API_URL\b/, "reads the backend URL"],
  [/\.INCIDENTGPT_API_MODE\b/, "reads the data-source mode"],
  [/\.INCIDENTGPT_OPERATOR_EMAILS\b/, "reads the operator allowlist"],
  [/IncidentGptError/, "contains the server-side backend client"],
  [/EVT-f40186c7/, "contains the recorded fixture data"],
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(m?js|css|html|map|json)$/.test(name)) yield full;
  }
}

export function findLeaks(publicDir) {
  const leaks = [];
  for (const file of walk(publicDir)) {
    const text = readFileSync(file, "utf8");
    for (const [pattern, reason] of FORBIDDEN) {
      if (pattern.test(text)) leaks.push({ file: path.relative(publicDir, file), reason });
    }
  }
  return leaks;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, ".output", "public");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!existsSync(publicDir)) {
    console.error("No build found at .output/public -- run `bun run build` first.");
    process.exit(2);
  }
  const leaks = findLeaks(publicDir);
  if (leaks.length === 0) {
    console.log("Browser bundle is clean: no server-only IncidentGPT code or data shipped.");
  } else {
    console.error("Server-only code or data is in the browser bundle:");
    for (const leak of leaks) console.error(`  ${leak.file}: ${leak.reason}`);
    process.exit(1);
  }
}
