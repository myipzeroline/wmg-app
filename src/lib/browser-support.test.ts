import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * The iPhone 6s, 7 and SE (the first) stop at iOS 15. Next.js builds its scripts for Safari 16.4 and newer unless
 * package.json names older browsers, and Safari 15 then refuses whole script files (a class `static {}` block, a
 * regular expression that looks behind): the page draws from the server but never starts, so there is no way to
 * sign in, the slides stand still and what the scripts draw never appears.
 */
const root = fileURLToPath(new URL("../..", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

describe("old iPhones (iOS 15 Safari)", () => {
  it("are among the browsers the scripts are built for", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { browserslist?: string[] };
    expect(pkg.browserslist).toEqual(expect.arrayContaining(["safari 15.4", "ios_saf 15.4"]));
  });

  it("can read every script: no regular expression looks behind, which Safari before 16.4 cannot parse", () => {
    const lookbehind = /\(\?<[=!]/;
    const offenders = sourceFiles(join(root, "src")).filter((file) => lookbehind.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
