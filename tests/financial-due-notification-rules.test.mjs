import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const rulesPath = new URL("../firebase-rules/Pest-Platform-Firebase-Rules-Custody-v17-Financial-Due-Notification-Read.json", import.meta.url);
const document = JSON.parse(readFileSync(fileURLToPath(rulesPath), "utf8"));
const rules = document.rules;
const notificationRule = rules.cashCustodyNotifications.$recipientUid.$notificationId;

test("financial due notification can only be marked read by its own recipient", () => {
  const write = notificationRule[".write"];
  assert.match(write, /auth\.uid === \$recipientUid/);
  assert.match(write, /data\.exists\(\) && newData\.exists\(\)/);
  assert.match(write, /data\.child\('type'\)\.val\(\) === 'financialDueCollection'/);
  assert.match(write, /data\.child\('read'\)\.val\(\) !== true/);
  assert.match(write, /newData\.child\('read'\)\.val\(\) === true/);
  assert.match(write, /newData\.child\('readAt'\)\.isNumber\(\)/);
});

test("financial due notification content and routing fields remain immutable", () => {
  const write = notificationRule[".write"];
  for (const field of ["id", "type", "recipientUid", "title", "description", "dueDate", "route", "dueItemCount", "createdAt"]) {
    assert.ok(write.includes("newData.child('" + field + "').val() === data.child('" + field + "').val()"),
      "recipient must not be able to change " + field);
  }
  const dueBranchStart = write.lastIndexOf("(auth.uid === $recipientUid && data.exists() && newData.exists() && data.child('type').val() === 'financialDueCollection'");
  assert.ok(dueBranchStart >= 0, "the due notification update must be a separate recipient-owned branch");
  const dueBranch = write.slice(dueBranchStart);
  assert.ok(!dueBranch.includes("!data.exists()"), "the recipient must not be allowed to create a due notification");
});

test("financial due notification validation matches the scheduled Worker payload", () => {
  const validate = notificationRule[".validate"];
  for (const field of ["id", "type", "title", "description", "dueDate", "route", "dueItemCount", "createdAt", "read", "readAt"]) {
    assert.ok(validate.includes("'" + field + "'"), "required notification field missing: " + field);
  }
  assert.ok(validate.includes("newData.child('route').val() === 'financialDueCollections'"));
  assert.ok(validate.includes("newData.child('dueItemCount').isNumber()"));
  assert.ok(validate.includes("newData.child('readAt').isNumber()"));
});

test("financial due notification validation accepts initial unread and later read states", () => {
  const validate = notificationRule[".validate"];
  assert.ok(validate.includes("newData.child('read').isBoolean()"));
  assert.ok(validate.includes("newData.child('read').val() === false"));
  assert.ok(validate.includes("!newData.child('readAt').exists()"));
  assert.ok(validate.includes("newData.child('read').val() === true"));
  assert.ok(validate.includes("newData.child('readAt').isNumber()"));
  assert.ok(validate.includes("newData.hasChildren(['id','type','title','description','dueDate','route','dueItemCount','createdAt','read'])"));
  assert.ok(validate.includes("(!newData.child('recipientUid').exists() || newData.child('recipientUid').val() === $recipientUid)"));
});

test("recipient can mark a legacy due notification without recipientUid as read", () => {
  const write = notificationRule[".write"];
  const validate = notificationRule[".validate"];
  const dueBranch = validate.slice(validate.lastIndexOf("(newData.child('type').val() === 'financialDueCollection'"));
  const otherNotificationBranches = validate.slice(0, validate.lastIndexOf("(newData.child('type').val() === 'financialDueCollection'"));
  assert.match(write, /auth\.uid === \$recipientUid/);
  assert.ok(write.includes("newData.child('recipientUid').val() === data.child('recipientUid').val()"));
  assert.ok(write.includes("data.child('read').val() !== true"));
  assert.ok(dueBranch.includes("(!newData.child('recipientUid').exists() || newData.child('recipientUid').val() === $recipientUid)"));
  assert.ok(!dueBranch.includes("newData.hasChildren(['id','type','recipientUid','title','description','dueDate','route','dueItemCount','createdAt','read'])"));
  assert.ok(otherNotificationBranches.includes("newData.child('recipientUid').val() === $recipientUid"));
  assert.ok(!otherNotificationBranches.includes("(!newData.child('recipientUid').exists() || newData.child('recipientUid').val() === $recipientUid)"));
  assert.ok(dueBranch.includes("newData.child('read').val() === true && newData.child('readAt').isNumber()"));
});


test("the financial data node remains closed to direct client reads and writes", () => {
  assert.equal(rules.financial[".read"], false);
  assert.equal(rules.financial[".write"], false);
  assert.deepEqual(rules.financial.inventory, { movements: { ".indexOn": ["invoiceId", "journalId"] } });
});

