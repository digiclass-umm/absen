import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const client = fs.readFileSync(new URL("../gas/Client.js.html", import.meta.url), "utf8");
const router = fs.readFileSync(new URL("../gas/Router.gs", import.meta.url), "utf8");

test("learning workspace loads materials assignments and announcements", () => {
  assert.match(client, /function renderLearningContent\(host\)/);
  assert.match(client, /loadTenantList\("LearningMaterials"\)/);
  assert.match(client, /loadTenantList\("Assignments"\)/);
  assert.match(client, /loadTenantList\("Announcements"\)/);
});

test("lecturers can publish learning resources and students can submit assignments", () => {
  assert.match(client, /api\("learning\.publish"/);
  assert.match(client, /api\("assignment\.submit"/);
  assert.match(router, /case "learning\.publish":/);
  assert.match(router, /case "assignment\.submit":/);
});

test("learning workspace is connected to lecturer and student content menu", () => {
  assert.match(client, /state\.activePage==="content" && \["LECTURER","STUDENT"\]/);
});

test("material links use the Database Kelas resource_uri field", () => {
  assert.match(client, /material\.resource_uri/);
  assert.doesNotMatch(client, /material\.attachment_uri/);
});
