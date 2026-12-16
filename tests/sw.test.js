import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const sw = readFileSync(join(root, "sw.js"), "utf8");
const config = readFileSync(join(root, "js/config.js"), "utf8");
const listed = [...sw.matchAll(/^\s+"(\.\/[^"]*)",$/gm)].map((m) => m[1]);

function walk(dir, ext) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) return walk(path, ext);
    return path.endsWith(ext) ? [`./${path}`] : [];
  });
}

test("cache name matches the app version", () => {
  const version = /VERSION = "([^"]+)"/.exec(config)[1];
  assert.equal(/CACHE_NAME = "([^"]+)"/.exec(sw)[1], `mazzio-v${version}`);
});

test("every listed file exists", () => {
  for (const path of listed) assert.ok(existsSync(join(root, path)), path);
});

test("every script, style, icon and font is cached", () => {
  const expected = [...walk("js", ".js"), ...walk("css", ".css"), ...walk("assets/icons", ".svg"), ...walk("assets/opengraph", ".png"), ...walk("typography", ".woff2")];
  for (const path of expected) assert.ok(listed.includes(path), `missing ${path}`);
});

test("manifest icons exist", () => {
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  for (const icon of manifest.icons) assert.ok(existsSync(join(root, icon.src)), icon.src);
});
