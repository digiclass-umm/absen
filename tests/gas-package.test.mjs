import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const gasDir = path.join(root, "gas");

test("Apps Script package includes a valid private V8 manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(gasDir, "appsscript.json"), "utf8"));
  assert.equal(manifest.runtimeVersion, "V8");
  assert.equal(manifest.timeZone, "Asia/Jayapura");
  assert.equal(manifest.webapp.executeAs, "USER_DEPLOYING");
  assert.equal(manifest.webapp.access, "MYSELF");
});

test("all HTML include_ references resolve to packaged templates", () => {
  const index = fs.readFileSync(path.join(gasDir, "Index.html"), "utf8");
  const names = [...index.matchAll(/include_\(["']([^"']+)["']\)/g)].map((match) => match[1]);
  assert.ok(names.length > 0);
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(gasDir, name + ".html")), "Missing template: " + name + ".html");
  }
});

test("GAS package contains the required entry points and all runtime file types", () => {
  for (const file of ["EntryPoint.gs", "Router.gs", "MainDatabase.gs", "ClassDatabase.gs", "Index.html", "Styles.html", "Client.js.html", "QRCode.html", "appsscript.json", ".claspignore"]) {
    assert.ok(fs.existsSync(path.join(gasDir, file)), "Missing package file: " + file);
  }
  const files = fs.readdirSync(gasDir);
  assert.ok(files.some((name) => name.endsWith(".gs")));
  assert.ok(files.some((name) => name.endsWith(".html")));
});

test("clasp package excludes documentation and license text from runtime upload", () => {
  const ignore = fs.readFileSync(path.join(gasDir, ".claspignore"), "utf8");
  assert.match(ignore, /\*\.md/);
  assert.match(ignore, /\*\.txt/);
  assert.match(ignore, /\.claspignore/);
  assert.equal(fs.existsSync(path.join(gasDir, ".clasp.json")), false, "Script ID must not be committed");
});
