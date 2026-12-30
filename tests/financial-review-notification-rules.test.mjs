import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const rulesPath = new URL("../firebase-rules/Pest-Platform-Firebase-Rules-Custody-v18-Project-Review-Notification-Read.json", import.meta.url);
const document = JSON.parse(readFileSync(fileURLToPath(rulesPath), "utf8"));
const rules = document.rules;
const notificationRule = rules.cashCustodyNotifications.$recipientUid.$notificationId;

test("project review notifications can only be marked read by their active recipient", () => {
  const write = notificationRule[".write"];
  assert.match(write, /auth\.uid === \$recipientUid/);
  assert.match(write, /data\.child\('type'\)\.val\(\) === 'financialReviewRequired'/);
  assert.match(write, /data\.child\('read'\)\.val\(\) !== true/);
  assert.match(write, /newData\.child\('read'\)\.val\(\) === true/);
  assert.match(write, /newData\.child\('readAt'\)\.isNumber\(\)/);
  assert.match(write, /newData\.child\('documentId'\)\.val\(\) === data\.child\('documentId'\)\.val\(\)/);
  assert.match(write, /newData\.child\('invoiceId'\)\.val\(\) === data\.child\('invoiceId'\)\.val\(\)/);
});

test("project review notification validation accepts documentId and invoiceId without assignmentId", () => {
  const validate = notificationRule[".validate"];
  const start = validate.lastIndexOf("(newData.child('type').val() === 'financialReviewRequired'");
  assert.ok(start >= 0, "a dedicated project-review validation branch exists");
  const branch = validate.slice(start);
  assert.ok(branch.includes("newData.hasChildren(['id','type','recipientUid','invoiceId','senderUid','senderName','title','description','createdAt','read'])"));
  assert.ok(branch.includes("(!newData.child('documentId').exists() || newData.child('documentId').isString())"));
  assert.ok(branch.includes("(!newData.child('assignmentId').exists() || newData.child('assignmentId').isString())"));
  assert.ok(!branch.includes("hasChildren(['id','type','recipientUid','assignmentId','invoiceId'"), "assignmentId is not mandatory for project notifications");
  assert.ok(branch.includes("newData.child('read').val() === false && !newData.child('readAt').exists()"));
  assert.ok(branch.includes("newData.child('read').val() === true && newData.child('readAt').isNumber()"));
});

test("notification reads stay recipient-only and financial data stays closed", () => {
  assert.match(rules.cashCustodyNotifications.$recipientUid[".read"], /auth\.uid === \$recipientUid/);
  assert.equal(rules.financial[".read"], false);
  assert.equal(rules.financial[".write"], false);
});

test("notification center gives project review alerts the correct action label and route reference", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("اضغط لفتح القيد ومراجعته"));
  assert.ok(html.includes("notification.invoiceId||notification.documentId||''"));
});
