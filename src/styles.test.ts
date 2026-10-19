import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The theme is a dark sci-fi HUD (the same look as the IncidentGPT console). The console checks
// its text colours against WCAG AA because the approval screens are audited; so does this app.
// This reads the real tokens out of styles.css, so a palette edit that breaks readability fails.
const css = readFileSync(join(process.cwd(), "src", "styles.css"), "utf8");

const rootBlock = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
const tokens = new Map<string, string>(
  [...rootBlock.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
);

type Rgb = [number, number, number];
type Color = { rgb: Rgb; alpha: number };

/** oklch(L C H [/ A]) -> sRGB 0-255. */
function parse(value: string): Color {
  const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(value);
  if (!m) throw new Error(`not an oklch colour: ${value}`);
  const [L, C, H] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180];
  const a = C * Math.cos(H);
  const b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin: Rgb = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ];
  const encode = (c: number) => {
    const v = Math.min(1, Math.max(0, c));
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  };
  return { rgb: lin.map(encode) as Rgb, alpha: m[4] === undefined ? 1 : Number(m[4]) };
}

const token = (name: string): Color => {
  const value = tokens.get(name);
  if (!value) throw new Error(`no token --${name}`);
  return parse(value);
};

/** A colour as it looks laid over `under` (what the browser draws for a translucent surface). */
const over = (top: Color, under: Rgb): Rgb =>
  top.rgb.map((c, i) => c * top.alpha + under[i]! * (1 - top.alpha)) as Rgb;

const luminance = ([r, g, b]: Rgb) => {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const solid = (name: string): Rgb => token(name).rgb;
// A translucent surface as it looks on the page behind it.
const onPage = (name: string): Rgb => over(token(name), solid("background"));

describe("the theme is always dark", () => {
  it("declares a dark colour scheme and has no light variant", () => {
    expect(rootBlock).toMatch(/color-scheme:\s*dark\s*;/);
    expect(css).not.toMatch(/prefers-color-scheme/);
  });

  it("stops all motion for people who ask for it", () => {
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*animation:\s*none\s*!important/);
  });

  it("writes every colour token in oklch, as the design system requires", () => {
    const colourTokens = [...tokens].filter(
      ([name]) => !/^(app-font|radius|color-scheme|gradient|shadow)/.test(name),
    );
    expect(colourTokens.length).toBeGreaterThan(30);
    for (const [name, value] of colourTokens) expect(value, `--${name}`).toMatch(/^oklch\(/);
  });
});

describe("text is readable on the surfaces it sits on (WCAG AA, 4.5:1)", () => {
  const surfaces: Record<string, Rgb> = {
    page: solid("background"),
    card: onPage("card"),
    popover: solid("popover"),
    muted: solid("muted"),
    secondary: solid("secondary"),
    accent: solid("accent"),
  };

  for (const [surfaceName, bg] of Object.entries(surfaces)) {
    it(`body text on ${surfaceName}`, () => {
      expect(contrast(solid("foreground"), bg)).toBeGreaterThanOrEqual(4.5);
    });
    it(`muted text on ${surfaceName}`, () => {
      expect(contrast(solid("muted-foreground"), bg)).toBeGreaterThanOrEqual(4.5);
    });
  }

  for (const name of ["primary", "success", "warning", "info", "destructive"]) {
    for (const surfaceName of ["page", "card", "popover"]) {
      it(`${name} text on ${surfaceName}`, () => {
        expect(contrast(solid(name), surfaces[surfaceName]!)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("the sidebar's text and its active link", () => {
    const sidebar = onPage("sidebar");
    expect(contrast(solid("sidebar-foreground"), sidebar)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(solid("sidebar-primary"), sidebar)).toBeGreaterThanOrEqual(4.5);
  });

  it("the severity colours", () => {
    for (const name of ["sev1", "sev2", "sev3", "sev4"]) {
      expect(contrast(solid(name), surfaces.card!), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("filled controls are readable", () => {
  it("dark text on the primary (cyan) fill", () => {
    expect(contrast(solid("primary-foreground"), solid("primary"))).toBeGreaterThanOrEqual(4.5);
  });

  it("dark text on the destructive fill", () => {
    expect(contrast(solid("destructive-foreground"), solid("destructive"))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("text on the demo badge", () => {
    const badge = over({ ...token("demo"), alpha: 0.2 }, onPage("card"));
    expect(contrast(solid("demo-foreground"), badge)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("chart colours stand out from the page (3:1, for graphics)", () => {
  for (const n of [1, 2, 3, 4, 5]) {
    it(`chart-${n}`, () => {
      expect(contrast(solid(`chart-${n}`), solid("background"))).toBeGreaterThanOrEqual(3);
    });
  }
});
