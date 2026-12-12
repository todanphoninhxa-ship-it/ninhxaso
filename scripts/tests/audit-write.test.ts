import { canonicalJson, matchesExisting, validateAuditBody } from "../../supabase/functions/audit-write/audit-core.ts";
function assert(
  condition: boolean,
  message: string,
): asserts condition {
  if (!condition) throw new Error(message);
}
const event={
  event_id:"11111111-1111-4111-8111-111111111111",
  request_id:"22222222-2222-4222-8222-222222222222",
  action:"SUA_THONG_BAO",detail:"Thông báo",module:"announcements",
  entity_type:"announcement",entity_id:"abc-123",
};
Deno.test("accepts supported audit event and maps action to module",()=>{
 const result=validateAuditBody(event);assert(result.ok,"valid event rejected");
});
Deno.test("rejects actor, result, source and client timestamp spoofing",()=>{
 for(const key of ["actor_user_id","actor_email","result","source","created_at"]){
  const result=validateAuditBody({...event,[key]:"spoof"});assert(!result.ok,"accepted forbidden "+key);
 }
});
Deno.test("rejects unsupported action and mismatched module",()=>{
 assert(!validateAuditBody({...event,action:"DELETE_ALL"}).ok,"unsupported action accepted");
 assert(!validateAuditBody({...event,module:"tasks"}).ok,"module mismatch accepted");
});
Deno.test("canonical JSON ignores object key insertion order",()=>{
 assert(canonicalJson({b:2,a:1})===canonicalJson({a:1,b:2}),"canonical form differs");
});
Deno.test("same idempotency key and payload matches only same actor",()=>{
 const result=validateAuditBody(event);assert(result.ok,"test event invalid");
 const existing={...result.input,id:event.event_id,actor_user_id:"admin-1",actor_email:"admin@example.test"};
 assert(matchesExisting(existing,result.input,"admin-1"),"same actor/payload did not match");
 assert(!matchesExisting(existing,result.input,"admin-2"),"different actor matched");
 assert(!matchesExisting({...existing,detail:"different"},result.input,"admin-1"),"different payload matched");
});
Deno.test("rejects detail over 2000 characters and non-object snapshots",()=>{
 assert(!validateAuditBody({...event,detail:"x".repeat(2001)}).ok,"oversized detail accepted");
 assert(!validateAuditBody({...event,before_data:["not","object"]}).ok,"array snapshot accepted");
});

Deno.test("same actor remains idempotent if the account email changes",()=>{
 const result=validateAuditBody(event);assert(result.ok,"test event invalid");
 const existing={...result.input,id:event.event_id,actor_user_id:"admin-1",actor_email:"old@example.test"};
 assert(matchesExisting(existing,result.input,"admin-1"),"email change incorrectly changed event identity");
});


Deno.test("requires detail as a string", () => {
  assert(!validateAuditBody({...event, detail: undefined}).ok, "missing detail accepted");
  assert(!validateAuditBody({...event, detail: null}).ok, "null detail accepted");
});
Deno.test("accepts detail up to 2000 characters", () => {
  assert(validateAuditBody({...event, detail: "x".repeat(2000)}).ok, "2000-character detail rejected");
});
Deno.test("rejects detail longer than 2000 characters", () => {
  assert(!validateAuditBody({...event, detail: "x".repeat(2001)}).ok, "oversized detail accepted");
});
Deno.test("accepts nullable request_id", () => {
  assert(validateAuditBody({...event, request_id: null}).ok, "nullable request_id rejected");
});
Deno.test("rejects forbidden client-controlled identity and result fields", () => {
  for (const key of ["actor_user_id","actor_email","result","source","created_at","role","is_admin"]) {
    assert(!validateAuditBody({...event, [key]: "spoof"}).ok, "accepted forbidden field " + key);
  }
});
