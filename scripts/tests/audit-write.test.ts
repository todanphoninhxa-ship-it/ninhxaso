import { ACTION_MODULE, canonicalJson, matchesExisting, validateAuditBody } from "../../supabase/functions/audit-write/audit-core.ts";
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
Deno.test("rejects oversized detail and non-object snapshots",()=>{
 assert(!validateAuditBody({...event,detail:"x".repeat(1001)}).ok,"oversized detail accepted");
 assert(!validateAuditBody({...event,before_data:["not","object"]}).ok,"array snapshot accepted");
});

Deno.test("same actor remains idempotent if the account email changes",()=>{
 const result=validateAuditBody(event);assert(result.ok,"test event invalid");
 const existing={...result.input,id:event.event_id,actor_user_id:"admin-1",actor_email:"old@example.test"};
 assert(matchesExisting(existing,result.input,"admin-1"),"email change incorrectly changed event identity");
});

Deno.test("maps newly covered modules to the expected audit actions",()=>{
 const expected:Record<string,string>={
  THU_HOI_THONG_BAO:"announcements",LUU_TRU_THONG_BAO:"announcements",
  KHOI_PHUC_THONG_BAO:"announcements",GHIM_THONG_BAO:"announcements",
  XEM_LICH_SU_THONG_BAO:"announcements",
  XEM_CHI_TIET_CONG_VIEC:"tasks",THEM_TEP_CONG_VIEC:"tasks",GO_TEP_CONG_VIEC:"tasks",
  XEM_HO_SO_PHAN_ANH:"feedbacks",XEM_LICH_SU_PHAN_ANH:"feedbacks",
  PHAN_HOI_PHAN_ANH:"feedbacks",DOI_TRANG_THAI_PHAN_ANH:"feedbacks",
  LUU_TRU_PHAN_ANH:"feedbacks",KHOI_PHUC_PHAN_ANH:"feedbacks",
  BAT_DAU_XOA_PHAN_ANH:"feedbacks",XOA_PHAN_ANH_VINH_VIEN:"feedbacks",
  XOA_PHAN_ANH_THAT_BAI:"feedbacks",
  DUYET_YEU_CAU_DINH_CHINH:"feedbacks",TU_CHOI_YEU_CAU_DINH_CHINH:"feedbacks",
  DUYET_YEU_CAU_THU_HOI:"feedbacks",TU_CHOI_YEU_CAU_THU_HOI:"feedbacks",
  TAO_NOI_DUNG_TRUYEN_THONG:"communication",SUA_NOI_DUNG_TRUYEN_THONG:"communication",
  CAP_NHAT_PHIEN_BAN_KENH:"communication",KHOI_PHUC_PHIEN_BAN_SOAN:"communication",
  TAO_MAU_TRUYEN_THONG:"communication",SUA_MAU_TRUYEN_THONG:"communication",
  LUU_TRU_MAU_TRUYEN_THONG:"communication",KHOI_PHUC_MAU_TRUYEN_THONG:"communication",
  TAO_NOI_DUNG_TU_MAU:"communication",LUU_TRU_NOI_DUNG_TRUYEN_THONG:"communication",
  KHOI_PHUC_NOI_DUNG_TRUYEN_THONG:"communication",XEM_PHIEN_BAN_TRUYEN_THONG:"communication",
 };
 for(const [action,module] of Object.entries(expected)){
  assert(ACTION_MODULE[action]===module,"wrong/missing module for "+action);
 }
});
Deno.test("accepts newly supported admin module actions",()=>{
 const actions=[
  ["XEM_CHI_TIET_CONG_VIEC","tasks"],["THEM_TEP_CONG_VIEC","tasks"],
  ["GO_TEP_CONG_VIEC","tasks"],["PHAN_HOI_PHAN_ANH","feedbacks"],
  ["XEM_LICH_SU_PHAN_ANH","feedbacks"],["TAO_NOI_DUNG_TRUYEN_THONG","communication"],
  ["CAP_NHAT_PHIEN_BAN_KENH","communication"],["CAP_NHAT_THONG_TIN","public_info"]
 ] as const;
 for(const [action,module] of actions){
  const result=validateAuditBody({...event,action,module});
  assert(result.ok,"new action rejected: "+action);
 }
});
