import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guards. They cannot prove the server functions are safe, but they do fail
// the moment someone adds an unguarded one, or lets a browser-shipped file reach the
// backend credentials -- the two mistakes that would quietly open the backend up.
const SRC = path.resolve(__dirname, "..", "..");
const HERE = __dirname;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const read = (file: string) => readFileSync(file, "utf8");
const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;

/** [start, end] offsets of each `.handler( ... )` argument list (the part the build strips from the browser bundle). */
function handlerSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  for (const match of text.matchAll(/\.handler\s*\(/g)) {
    const open = match.index! + match[0].length - 1;
    let depth = 0;
    for (let i = open; i < text.length; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0) {
        spans.push([open, i]);
        break;
      }
    }
  }
  return spans;
}

describe("every IncidentGPT server function is guarded", () => {
  const functionFiles = readdirSync(HERE)
    .filter((f) => f.endsWith(".functions.ts"))
    .map((f) => path.join(HERE, f));

  it("there are server functions to check", () => {
    expect(functionFiles.length).toBeGreaterThan(0);
  });

  it("each is declared with the operator middleware attached", () => {
    for (const file of functionFiles) {
      const text = read(file);
      const declared = count(text, /createServerFn\s*\(/g);
      const guarded = count(
        text,
        /createServerFn\s*\([^)]*\)\s*\.middleware\(\[\s*requireOperator\s*\]\)/g,
      );
      expect(declared, file).toBeGreaterThan(0);
      expect(guarded, `${file}: every createServerFn needs .middleware([requireOperator])`).toBe(
        declared,
      );
      expect(count(text, /\.handler\s*\(/g), file).toBe(declared);
    }
  });

  it("none is built through a helper: the compiler only recognises createServerFn written in the file", () => {
    // Wrapping it makes the compiler treat the handler as ordinary browser code: the
    // handler body then ships to the browser and the middleware never attaches.
    for (const file of [...functionFiles, path.join(HERE, "operator-middleware.ts")]) {
      const text = read(file);
      expect(text, file).not.toMatch(/operatorServerFn/);
      expect(text, file).not.toMatch(/=\s*\([^)]*\)\s*=>\s*createServerFn/);
    }
  });

  it("no server-only module is imported at the top of a file that ships to the browser", () => {
    for (const file of functionFiles) {
      expect(read(file), file).not.toMatch(/^import[^;]*\.server["']/m);
    }
  });

  it("every dynamic import sits inside a handler body, where the build strips it from the browser bundle", () => {
    // A dynamic import in a top-level helper is NOT stripped: the build then emits the
    // imported module (here, the backend client and the recorded fixtures) as a
    // browser-visible chunk. That is exactly the mistake this guards against.
    for (const file of functionFiles) {
      const text = read(file);
      const spans = handlerSpans(text);
      const imports = [...text.matchAll(/\bimport\s*\(/g)];
      expect(imports.length, file).toBeGreaterThan(0);
      for (const match of imports) {
        const at = match.index!;
        expect(
          spans.some(([start, end]) => at > start && at < end),
          `${file}: a dynamic import at offset ${at} is outside every handler body`,
        ).toBe(true);
      }
    }
  });
});

describe("there is exactly one fixture mechanism", () => {
  it("the old ?demo=1 switch is gone", () => {
    for (const file of sourceFiles(SRC)) {
      const text = read(file);
      expect(text, file).not.toMatch(/\?demo=1/);
      expect(text, file).not.toMatch(/\bdemo\s*:\s*z\./); // validateSearch({ demo: ... })
      expect(text, file).not.toMatch(/search=\{\{\s*demo/); // <Link search={{ demo: true }}>
    }
  });

  it("demo data enters only through fixtures.ts, which only source.ts imports", () => {
    const importers = (name: string) =>
      sourceFiles(SRC)
        .filter((f) =>
          new RegExp(String.raw`from\s+["'](\./|@/lib/incidentgpt/)${name}["']`).test(read(f)),
        )
        .map((f) => path.basename(f))
        .sort();
    expect(importers("demo-telemetry")).toEqual(["fixtures.ts"]);
    expect(importers("fixtures")).toEqual(["source.ts"]);
  });
});

describe("the backend credentials never reach the browser", () => {
  const browserShipped = sourceFiles(SRC).filter(
    (f) =>
      !f.endsWith(".server.ts") &&
      !f.includes(`${path.sep}test${path.sep}`) &&
      !f.endsWith("operator-middleware.ts"),
  );

  it("no browser-shipped file reads the API token (help text may name the variable; code may not read it)", () => {
    for (const file of browserShipped) {
      expect(read(file), file).not.toMatch(
        /\.\s*INCIDENTGPT_API_TOKEN\b|\[\s*["']INCIDENTGPT_API_TOKEN["']\s*\]/,
      );
    }
  });

  // The one client-visible switch. It is a non-secret UI toggle (demo data on/off).
  const ALLOWED_VITE = "VITE_INCIDENTGPT_FIXTURES";
  const ROOT = path.resolve(SRC, "..");
  const envFiles = [".env", ".env.integration.example"]
    .map((name) => path.join(ROOT, name))
    .filter((file) => existsSync(file));

  it("the only VITE_INCIDENTGPT variable is the non-secret fixtures flag", () => {
    // Anything else under that prefix would be baked into the browser bundle: the
    // backend URL, the token, the operator allowlist must stay server-only.
    for (const file of [...sourceFiles(SRC), ...envFiles]) {
      for (const name of read(file).match(/VITE_INCIDENTGPT\w*/g) ?? []) {
        expect(name, file).toBe(ALLOWED_VITE);
      }
    }
  });

  it("no VITE_ variable is named after the backend token, URL or operator allowlist", () => {
    const sensitive = /VITE_\w*(INCIDENTGPT_API|OPERATOR|ALLOWLIST|SERVICE_TOKEN)\w*/;
    for (const file of [...sourceFiles(SRC), ...envFiles]) {
      expect(read(file), file).not.toMatch(sensitive);
    }
  });

  it("the fixtures flag is read in exactly one place, and demo mode cannot reach the network", () => {
    // (Reads, not mentions: comments and docs may name the flag.)
    const readers = sourceFiles(SRC).filter((f) =>
      new RegExp(String.raw`import\.meta\.env\.${ALLOWED_VITE}`).test(read(f)),
    );
    expect(readers.map((f) => path.basename(f))).toEqual(["data-mode.tsx"]);
    // data-mode decides between live and fixtures; it must not import the server
    // functions or the backend client, so fixture mode has no way to make a request.
    expect(read(path.join(HERE, "data-mode.tsx"))).not.toMatch(
      /from\s+["'][^"']*(incidents\.functions|client\.server|incidents\.server)["']/,
    );
  });

  it("only source.ts imports the server functions", () => {
    const importers = sourceFiles(SRC).filter((f) =>
      /from\s+["'][^"']*incidents\.functions["']/.test(read(f)),
    );
    expect(importers.map((f) => path.basename(f))).toEqual(["source.ts"]);
  });

  it("the route files never import the backend client", () => {
    for (const file of sourceFiles(path.join(SRC, "routes"))) {
      // (Supabase's own integrations/supabase/client.server is a different module.)
      expect(read(file), file).not.toMatch(/incidentgpt\/client\.server/);
    }
  });
});
