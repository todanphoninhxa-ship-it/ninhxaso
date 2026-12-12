import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');
const html = read('index.html');
const core = read('supabase/functions/audit-write/audit-core.ts');
const feedback = read('supabase/functions/feedback-portal/index.ts');
const atomicMigration = read('supabase/migrations/20261228000000_feedback_admin_atomic_audit.sql');
const cleanupMigration = read('supabase/migrations/20261229000000_feedback_attachment_cleanup_recovery.sql');
const cleanupHelper = read('supabase/functions/feedback-portal/attachment-cleanup.ts');
const communication = read('communication.js');

const clientBlock = html.match(/const modules=\{([\s\S]*?)\n\s*\};/);
const serverBlock = core.match(/export const ACTION_MODULE:[\s\S]*?=\s*\{([\s\S]*?)\n\};/);
if (!clientBlock || !serverBlock) throw new Error('Cannot locate client/server audit action maps.');

const client = new Map([...clientBlock[1].matchAll(/([A-Z_]+):'([^']+)'/g)].map((m) => [m[1], m[2]]));
const server = new Map([...serverBlock[1].matchAll(/([A-Z_]+):"([^"]+)"/g)].map((m) => [m[1], m[2]]));

for (const [action, module] of client) {
  if (server.get(action) !== module) throw new Error('Server mapping missing/mismatched: ' + action + ' -> ' + module);
}
for (const [action, module] of server) {
  if (client.get(action) !== module) throw new Error('Client mapping missing/mismatched: ' + action + ' -> ' + module);
}
if (client.size !== server.size) throw new Error('Client/server action maps have different sizes.');

const feedbackActions = [
  'DOI_TRANG_THAI_PHAN_ANH','PHAN_HOI_PHAN_ANH','LUU_TRU_PHAN_ANH',
  'KHOI_PHUC_PHAN_ANH','BAT_DAU_XOA_PHAN_ANH','XOA_PHAN_ANH_VINH_VIEN',
  'XOA_PHAN_ANH_THAT_BAI','DUYET_YEU_CAU_DINH_CHINH',
  'TU_CHOI_YEU_CAU_DINH_CHINH','DUYET_YEU_CAU_THU_HOI',
  'TU_CHOI_YEU_CAU_THU_HOI','XEM_LICH_SU_PHAN_ANH'
];
for (const action of feedbackActions) {
  if (!feedback.includes(action) && !atomicMigration.includes(action)) throw new Error('Feedback server audit action not wired: ' + action);
}
const communicationActions = [
  'TAO_NOI_DUNG_TRUYEN_THONG','SUA_NOI_DUNG_TRUYEN_THONG',
  'CAP_NHAT_PHIEN_BAN_KENH','KHOI_PHUC_PHIEN_BAN_SOAN',
  'TAO_MAU_TRUYEN_THONG','SUA_MAU_TRUYEN_THONG',
  'LUU_TRU_MAU_TRUYEN_THONG','KHOI_PHUC_MAU_TRUYEN_THONG',
  'TAO_NOI_DUNG_TU_MAU','LUU_TRU_NOI_DUNG_TRUYEN_THONG',
  'KHOI_PHUC_NOI_DUNG_TRUYEN_THONG','XEM_PHIEN_BAN_TRUYEN_THONG'
];
for (const action of communicationActions) {
  if (!communication.includes(action)) throw new Error('Communication audit action not wired: ' + action);
}
if (!html.includes("window.nxLogAudit = logAudit;")) throw new Error('Communication audit bridge is missing.');
if (!html.includes("logAudit('XEM_CHI_TIET_CONG_VIEC'")) throw new Error('Task detail view audit is missing.');
if (!html.includes("logAudit('THEM_TEP_CONG_VIEC'")) throw new Error('Task attachment add audit is missing.');
if (!html.includes("logAudit('GO_TEP_CONG_VIEC'")) throw new Error('Task attachment removal audit is missing.');


if (!feedback.includes('db.rpc("nx_admin_feedback_mutation"')) {
  throw new Error('Feedback admin mutations are not routed through the atomic audit RPC.');
}
for (const invariant of [
  'SECURITY DEFINER',
  "SET search_path = ''",
  'REVOKE ALL PRIVILEGES ON FUNCTION public.nx_admin_feedback_mutation',
  'TO service_role',
  '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'
]) {
  if (!atomicMigration.includes(invariant)) throw new Error('Atomic feedback RPC security invariant missing: ' + invariant);
}

console.log('Audit coverage validated: ' + client.size + ' synchronized action/module mappings; feedback, communication, task and attachment-cleanup recovery hooks present.');

for (const invariant of ['feedback_attachment_cleanup_jobs','nx_capture_feedback_attachment_cleanup','nx_claim_feedback_attachment_cleanup','nx_finish_feedback_attachment_cleanup','lease_until','ENABLE ROW LEVEL SECURITY']) {
  if (!cleanupMigration.includes(invariant)) throw new Error('Attachment cleanup recovery migration invariant missing: '+invariant);
}
for (const invariant of ['removeFeedbackAttachmentObjects','feedback-attachments','list(feedbackId','alreadyMissing']) {
  if (!cleanupHelper.includes(invariant)) throw new Error('Attachment cleanup helper invariant missing: '+invariant);
}
if (!feedback.includes('admin_retry_attachment_cleanup') || !feedback.includes('nx_claim_feedback_attachment_cleanup') || !feedback.includes('nx_finish_feedback_attachment_cleanup')) {
  throw new Error('Feedback attachment cleanup retry endpoint is not wired.');
}
