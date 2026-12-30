import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const learning = readFileSync(new URL("../gas/LearningService.gs", import.meta.url), "utf8");
const auth = readFileSync(new URL("../gas/AuthorizationService.gs", import.meta.url), "utf8");

test("lecturer content publication is limited to assigned offerings", () => {
  const body = learning.slice(learning.indexOf("function publishLearningResource_"), learning.indexOf("function submitAssignment_"));
  assert.match(body, /requireTenantActorPermission_\(actor,"content\.manage",tenantId\)/);
  assert.match(body, /hasAdminScope/);
  assert.match(body, /assertLecturerAssignedToOffering_\(db,current\.offering_id,actor\.userId\)/);
  assert.match(body, /if\(sheetName==="Quizzes"&&status==="published"\)/);
  assert.match(body, /if\(!questions\.length\)throw new Error\("VALIDATION_FAILED"\)/);
});

test("announcement publishing permission is limited to class and institution administrators", () => {
  assert.match(learning, /requireTenantActorPermission_\(actor,"announcement\.manage",tenantId\)/);
  assert.match(auth, /CLASS_ADMIN:[\s\S]*"announcement\.manage"/);
  assert.match(auth, /SUPER_ADMIN:[\s\S]*"announcement\.manage"/);
});
