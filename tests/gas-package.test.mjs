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
  for (const file of ["EntryPoint.gs", "Router.gs", "MainDatabase.gs", "ClassDatabase.gs", "Index.html", "Styles.html", "Client.js.html", "QRCode.html", "appsscript.json"]) {
    assert.ok(fs.existsSync(path.join(gasDir, file)), "Missing package file: " + file);
  }
  const files = fs.readdirSync(gasDir);
  assert.ok(files.some((name) => name.endsWith(".gs")));
  assert.ok(files.some((name) => name.endsWith(".html")));
});

test("GAS package does not require an external CLI configuration", () => {
  const files = fs.readdirSync(gasDir);
  assert.equal(files.includes(".claspignore"), false);
  assert.equal(files.includes(".clasp.json"), false, "Script ID must not be committed");
  assert.ok(files.every((name) => name.endsWith(".gs") || name.endsWith(".html") ||
    name === "appsscript.json" || name === "QRGEN_LICENSE.txt"));
});
