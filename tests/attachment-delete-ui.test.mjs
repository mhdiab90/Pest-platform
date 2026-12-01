import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("record attachments, chat files, and previews provide delete actions", () => {
  assert.match(app, /canDeleteRecordAttachment\(entityType,entityId\)/);
  assert.match(app, /canDeleteRecordAttachment\('message'\)/);
  assert.match(app, /removeRecordAttachment\('message',messageId,file\)/);
  assert.match(app, /attachmentPreview\.onDelete/);
  assert.match(app, /async function deleteAttachmentFromPreview\(\)/);
  assert.match(app, /async function removeRecordAttachment\(entityType,entityId,attachment\)/);
});

test("screen-level attachment controls are available across application screens", () => {
  assert.match(app, /const mainScreenAttachmentModules=/);
  assert.match(app, /screenAttachmentModalOpen&&attachmentManagerContext/);
  assert.match(app, /renderRecordAttachments\(attachmentManagerContext\.entityType,attachmentManagerContext\.entityId,'',attachmentManagerContext\.onDelete\)/);
  assert.match(app, /renderRecordAttachmentLauncher\(/);
  assert.match(app, /fixed inset-0 z-\[170\]/);
  assert.match(app, /canAddRecordAttachment\(entityType,entityId\)/);
  assert.match(app, /layout='side',onDelete=null/);
  assert.match(app, /canEditRecordAttachment\(entityType,entityId\)/);
  assert.match(app, /canDeleteRecordAttachment\(entityType,entityId\)/);
  assert.match(app, /layout:'modal'/);
  assert.match(app, /layout:'side'/);
  assert.match(app, /onAttachmentScreenChange=/);
  assert.match(app, /onManageRecordAttachments=/);
});

test("attachment manager and common record screens use the same Worker delete endpoint", () => {
  assert.match(app, /attachmentWorkerRequest\('\/attachments','DELETE',\{id:attachment\.id,entityType:attachmentEntityType,entityId:attachmentEntityId\}\)/);
  assert.match(app, /attachmentWorkerRequest\('\/attachments','DELETE',\{id:attachment\.id,entityType,entityId\}\)/);
});

const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");

test("Google Drive status detects invalid refresh tokens and asks for reauthorization", () => {
  assert.match(worker, /error\.reauthorizationRequired=code==="invalid_grant"/);
  assert.match(worker, /await googleDriveAccessToken\(env,connection\)/);
  assert.match(worker, /needsReauthorization,authorizationStatus,authorizationError/);
  assert.match(app, /driveConnectionStatus\.needsReauthorization/);
  assert.match(app, /Reconnect Google Drive account/);
  assert.match(app, /connected:false,needsReauthorization:true,authorizationStatus:'reauthorization_required'/);
  assert.match(app, /attachment-appsscript-gateway-20261125-4/);
});


test("financial attachment manager supports finance view grants and metadata-aware deletes", () => {
  assert.match(app, /function canViewRecordAttachment\(entityType,entityId\)/);
  assert.match(app, /financialScreenPermissionModule\(entityType,entityId\)/);
  assert.match(app, /attachmentManagerContext\.onDelete/);
  assert.match(app, /onManageRecordAttachments=\{\(entityType,entityId,label,onDelete,onChanged\)=>\{/);
  assert.match(app, /openRecordAttachmentManager\(entityType,entityId,label,onDelete,onChanged\)/);
  assert.match(app, /typeof onDelete==='function'\?await onDelete\(item\):await removeRecordAttachment\(entityType,entityId,item\)/);
  assert.doesNotMatch(app, /remove duplicate custody add control/);
});


test("record attachment picker queues files and saves them only after explicit Save", () => {
  assert.match(app, /attachmentManagerPendingFiles/);
  assert.match(app, /setAttachmentManagerPendingFiles\(old=>\[\.\.\.old,\.\.\.files\]\)/);
  assert.doesNotMatch(app, /void uploadRecordAttachments\(entityType,entityId,files\)/);
  assert.match(app, /async function saveRecordAttachmentManager\(\)/);
  assert.match(app, /closeRecordAttachmentManager\(true\)/);
  assert.match(app, /حفظ والعودة/);
  assert.match(app, /Selected files upload only when you press Save/);
});

test("saving record attachments refreshes the source attachment list before closing the manager", () => {
  assert.match(app, /await refreshRecordAttachmentPanel\(entityType,entityId\)/);
  assert.match(app, /context\.onChanged\(result\.attachments\)/);
  assert.match(app, /setScreenAttachmentModalOpen\(false\)/);
  assert.match(app, /onChanged\}/);
});
