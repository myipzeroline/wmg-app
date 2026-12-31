import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { LEGACY_COLORS_SCRIPT, LEGACY_COLORS_VERSION } from "./legacy-colors";

type Look = (name: string) => string | null;
type Shim = {
  rewriteValue: (value: string, look: Look) => string | null;
  declarations: (cssText: string) => { name: string; value: string; important: boolean }[];
  start: (win: unknown) => void;
};
const shim = createRequire(import.meta.url)("../../public/legacy-colors.js") as Shim;

/* What getComputedStyle(<html>) gives for the New Year theme on iOS 15: the root's values, var() filled in, calc() not worked out. */
const NEW_YEAR: Record<string, string> = {
  "--velvet-h": "268",
  "--velvet-c": "0.55",
  "--velvet-l": "-0.008",
  "--accent-h": "270",
  "--accent-c": "0.8",
  "--gold-l": "0.02",
  "--gold-c": "0.85",
  "--gold-h": "-2",
  "--color-coral": "oklch(0.74 0.13 32)",
  "--color-velvet-900": "oklch(calc(.185 + -0.008) calc(.034 * 0.55) 268)",
  "--color-gold-400": "oklch(calc(.84 + 0.02) calc(.135 * 0.85) calc(86 + -2))",
};
const look: Look = (name) => NEW_YEAR[name] ?? "";

/** The lab() colours in a value, as [lightness %, a, b, alpha]. */
function labs(value: string | null): number[][] {
  return [...(value ?? "").matchAll(/lab\(([-\d.]+)% ([-\d.]+) ([-\d.]+)(?: \/ ([\d.]+))?\)/g)].map((m) => [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]]);
}
/** Close to the colour Lightning CSS (the build's own CSS engine) works out for the same value. */
function expectLab(actual: number[] | undefined, expected: number[], tolerance = 0.05) {
  expect(actual).toBeDefined();
  expected.forEach((v, i) => expect(Math.abs((actual as number[])[i] - v)).toBeLessThanOrEqual(tolerance));
}

describe("legacy colours: a value rewritten for old Safari", () => {
  it("works out a theme colour made with calc() and var() (the page ground, velvet 900)", () => {
    const out = shim.rewriteValue("oklch(calc(.185 + var(--velvet-l)) calc(.034 * var(--velvet-c)) var(--velvet-h))", look);
    expect(out).toMatch(/^lab\([^()]*\)$/);
    expectLab(labs(out)[0], [4.917, 0.33, -5.968, 1]);
  });

  it("works out the gold and ruby the buttons and their lettering use", () => {
    expectLab(labs(shim.rewriteValue("oklch(calc(.84 + var(--gold-l)) calc(.135 * var(--gold-c)) calc(86 + var(--gold-h)))", look))[0], [83.972, 7.812, 48.165, 1]);
    expectLab(labs(shim.rewriteValue("oklch(.33 calc(.12 * var(--accent-c)) var(--accent-h))", look))[0], [21.21, 9.28, -34.169, 1]);
    expectLab(labs(shim.rewriteValue("oklch(calc(.25 + var(--gold-l)) calc(.05 * var(--gold-c)) calc(55 + var(--gold-h)))", look))[0], [15.11, 9.791, 14.348, 1]);
  });

  it("turns a see-through colour (color-mix with transparent, Tailwind's /60) into the colour with that alpha", () => {
    const out = shim.rewriteValue("color-mix(in srgb, oklch(calc(.27 + var(--velvet-l)) calc(.046 * var(--velvet-c)) var(--velvet-h)) 60%, transparent)", look);
    expectLab(labs(out)[0], [14.225, 0.542, -9.291, 0.6]);
    expectLab(labs(shim.rewriteValue("color-mix(in oklab, var(--color-velvet-900) 45%, transparent)", look))[0], [4.917, 0.33, -5.968, 0.45]);
  });

  it("mixes two colours in the space named, as color-mix() does", () => {
    expectLab(labs(shim.rewriteValue("color-mix(in oklch, var(--color-coral) 24%, var(--color-velvet-900))", look))[0], [19.631, 8.437, -14.629, 1]);
    expectLab(labs(shim.rewriteValue("color-mix(in oklab, var(--color-coral) 24%, var(--color-velvet-900))", look))[0], [19.892, 8.686, 0.99, 1]);
    // in sRGB Lightning CSS rounds the result to #442e30, so allow for that rounding
    expectLab(labs(shim.rewriteValue("color-mix(in srgb, var(--color-coral) 24%, var(--color-velvet-900))", look))[0], [21.667, 10.664, 2.958, 1], 0.4);
    // a colour with no hue (black) takes the other's: Safari and Chrome give oklch(0.3612 0.048195 84) here (Lightning CSS
    // keeps the gold's chroma instead, so it is not the yardstick for this one)
    expectLab(labs(shim.rewriteValue("color-mix(in oklch, var(--color-gold-400), black 58%)", look))[0], [25.988, 3.281, 20.229, 1]);
  });

  it("reads the lab() and display-p3 colours the build writes for wide-colour screens", () => {
    for (const coral of ["lab(68.7165% 38.7702 28.8114)", "color(display-p3 .891364 .561256 .482639)", "#f18a76"]) {
      expectLab(labs(shim.rewriteValue(`color-mix(in srgb, ${coral} 24%, oklch(calc(.185 + var(--velvet-l)) calc(.034 * var(--velvet-c)) var(--velvet-h)))`, look))[0], [21.667, 10.664, 2.958, 1], 0.5);
    }
  });

  it("changes only the colours inside a longer value", () => {
    const out = shim.rewriteValue("radial-gradient(70rem 40rem at 50% -10rem, oklch(calc(.3 + var(--velvet-l)) calc(.06 * var(--velvet-c)) var(--velvet-h) / .6), transparent 70%), radial-gradient(circle at 1px 1px, lab(100% 0 0/.045) 1px, transparent 1.5px)", look);
    expect(out).toMatch(/^radial-gradient\(70rem 40rem at 50% -10rem, lab\([^()]+ \/ 0\.6\), transparent 70%\), radial-gradient\(circle at 1px 1px, lab\(100% 0 0\/\.045\) 1px, transparent 1\.5px\)$/);
  });

  it("gives a colour whose hue is set on each element (the game cards' glow) its lightness as a percentage, all iOS 15 needs", () => {
    const perCard: Look = (name) => (name === "--h" ? null : look(name));
    expect(shim.rewriteValue("radial-gradient(75% 55% at 50% 32%, oklch(.62 .17 var(--h) / .5), transparent 72%)", perCard)).toBe("radial-gradient(75% 55% at 50% 32%, oklch(62% .17 var(--h) / .5), transparent 72%)");
    expect(shim.rewriteValue("oklch(0.85 .17 var(--h))", perCard)).toBe("oklch(85% .17 var(--h))");
  });

  it("leaves alone what it cannot know: a colour set lower down the page, the text colour, or nothing to change", () => {
    expect(shim.rewriteValue("color-mix(in oklch, var(--b), transparent 55%)", (name) => (name === "--b" ? null : look(name)))).toBeNull();
    expect(shim.rewriteValue("color-mix(in oklch, var(--unset), transparent 55%)", look)).toBeNull();
    expect(shim.rewriteValue("color-mix(in oklab, currentcolor 50%, transparent)", look)).toBeNull();
    expect(shim.rewriteValue("var(--color-velvet-900)", look)).toBeNull();
    expect(shim.rewriteValue("oklch(calc(.185 + var(--velvet-l)) 0.1 2rem)", look)).toBeNull();
    // a var() with a fallback takes the fallback when the root has no value
    expectLab(labs(shim.rewriteValue("oklch(var(--unset, 1) 0 0)", look))[0], [100, 0, 0, 1]);
  });
});

describe("legacy colours: the declarations of a rule", () => {
  it("splits them, keeping !important and what is inside quotes and brackets", () => {
    expect(shim.declarations('--x: oklch(0.5 0.1 100); background: url("a;b.png") , red ; color: red !important')).toEqual([
      { name: "--x", value: "oklch(0.5 0.1 100)", important: false },
      { name: "background", value: 'url("a;b.png") , red', important: false },
      { name: "color", value: "red", important: true },
    ]);
  });
});

describe("legacy colours: the page's style sheets", () => {
  type Rule = { selectorText?: string; style: { cssText: string; length: number; [i: number]: string; setProperty: (n: string, v: string, p: string) => void }; cssRules?: Rule[]; sets: string[][] };
  function rule(selectorText: string | undefined, cssText: string, cssRules?: Rule[]): Rule {
    const sets: string[][] = [];
    const names = shim.declarations(cssText).map((d) => d.name);
    const style = Object.assign({ cssText, length: names.length, setProperty: (n: string, v: string, p: string) => sets.push([n, v, p]) }, names);
    return { selectorText, style, cssRules, sets };
  }

  it("rewrites each value in place and leaves the rest", () => {
    const tokens = rule(":root, :host", "--color-velvet-900: oklch(calc(.185 + var(--velvet-l)) calc(.034 * var(--velvet-c)) var(--velvet-h)); --font-sans: Anuphan;");
    const translucent = rule(".bg-velvet-800\\/60", "background-color: color-mix(in srgb, oklch(calc(.27 + var(--velvet-l)) calc(.046 * var(--velvet-c)) var(--velvet-h)) 60%, transparent) !important;");
    const plain = rule(".bg-velvet-900", "background-color: var(--color-velvet-900);");
    // --b is set on each ornament, so a colour made from it cannot be worked out once for the page; --b itself can
    const ornament = rule(".fx i", "--b: oklch(.7 .1 30);");
    const glow = rule(".fx i::after", "box-shadow: 0 0 .875rem color-mix(in oklch, var(--b), transparent 55%);");
    const media = { cssRules: [glow] } as unknown as Rule;
    const layer = { cssRules: [tokens] } as unknown as Rule;
    const sheet = { cssRules: [layer, translucent, plain, ornament, media] };
    const listeners: string[] = [];
    const win = {
      document: {
        documentElement: {},
        styleSheets: [sheet, { get cssRules(): never { throw new Error("another site's sheet") } }],
        addEventListener: (type: string) => listeners.push(type),
      },
      addEventListener: (type: string) => listeners.push(type),
      getComputedStyle: () => ({ getPropertyValue: (name: string) => NEW_YEAR[name] ?? "" }),
    };
    shim.start(win);

    expect(tokens.sets.map(([n, , p]) => [n, p])).toEqual([["--color-velvet-900", ""]]);
    expectLab(labs(tokens.sets[0][1])[0], [4.917, 0.33, -5.968, 1]);
    expect(translucent.sets.map(([n, , p]) => [n, p])).toEqual([["background-color", "important"]]);
    expectLab(labs(translucent.sets[0][1])[0], [14.225, 0.542, -9.291, 0.6]);
    expect(plain.sets).toEqual([]);
    expect(ornament.sets.map(([n]) => n)).toEqual(["--b"]);
    expect(glow.sets).toEqual([]);
    expect(listeners).toEqual(expect.arrayContaining(["DOMContentLoaded", "load"]));
  });
});

describe("legacy colours: who loads them", () => {
  function load(supports: ((property: string, value: string) => boolean) | null) {
    const written: string[] = [];
    const win = { CSS: supports ? { supports } : undefined };
    new Function("window", "document", LEGACY_COLORS_SCRIPT)(win, { write: (html: string) => written.push(html) });
    return written;
  }

  it("is nobody on a browser that draws the site's colours", () => {
    expect(load(() => true)).toEqual([]);
  });

  it("is iOS 15 Safari (no decimal lightness in oklch()) and 16.0–16.1 (no color-mix()), before the first paint", () => {
    const tag = `<script src="/legacy-colors.js?v=${LEGACY_COLORS_VERSION}"></script>`;
    expect(load((_, value) => !/^oklch\(0\.5 /.test(value))).toEqual([tag]);
    expect(load((_, value) => !value.startsWith("color-mix("))).toEqual([tag]);
  });

  it("is nobody where CSS.supports is missing, and it never ends the inline script early", () => {
    expect(load(null)).toEqual([]);
    expect(LEGACY_COLORS_SCRIPT).not.toContain("</script>");
  });
});
