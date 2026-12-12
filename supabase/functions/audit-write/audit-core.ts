export type AuditInput = {
  event_id: string;
  request_id?: string | null;
  action: string;
  detail?: string | null;
  module: string;
  entity_type?: string | null;
  entity_id?: string | null;
  before_data?: Record<string, unknown> | null;
  after_data?: Record<string, unknown> | null;
  reason?: string | null;
};
export const ACTION_MODULE: Record<string,string> = {
  TAO_THONG_BAO:"announcements", SUA_THONG_BAO:"announcements",
  THU_HOI_THONG_BAO:"announcements", LUU_TRU_THONG_BAO:"announcements",
  KHOI_PHUC_THONG_BAO:"announcements", GHIM_THONG_BAO:"announcements",
  XEM_LICH_SU_THONG_BAO:"announcements",
  THEM_CONG_VIEC:"tasks", SUA_CONG_VIEC:"tasks",
  CAP_NHAT_KET_QUA_CONG_VIEC:"tasks", DOI_TRANG_THAI_VIEC:"tasks",
  LUU_TRU_CONG_VIEC:"tasks", KHOI_PHUC_CONG_VIEC:"tasks",
  XEM_CHI_TIET_CONG_VIEC:"tasks", THEM_TEP_CONG_VIEC:"tasks", GO_TEP_CONG_VIEC:"tasks",
  XEM_HO_SO_PHAN_ANH:"feedbacks", XEM_LICH_SU_PHAN_ANH:"feedbacks",
  PHAN_HOI_PHAN_ANH:"feedbacks", DOI_TRANG_THAI_PHAN_ANH:"feedbacks",
  LUU_TRU_PHAN_ANH:"feedbacks", KHOI_PHUC_PHAN_ANH:"feedbacks",
  BAT_DAU_XOA_PHAN_ANH:"feedbacks", XOA_PHAN_ANH_VINH_VIEN:"feedbacks",
  XOA_PHAN_ANH_THAT_BAI:"feedbacks",
  DUYET_YEU_CAU_DINH_CHINH:"feedbacks", TU_CHOI_YEU_CAU_DINH_CHINH:"feedbacks",
  DUYET_YEU_CAU_THU_HOI:"feedbacks", TU_CHOI_YEU_CAU_THU_HOI:"feedbacks",
  TAO_NOI_DUNG_TRUYEN_THONG:"communication", SUA_NOI_DUNG_TRUYEN_THONG:"communication",
  CAP_NHAT_PHIEN_BAN_KENH:"communication", KHOI_PHUC_PHIEN_BAN_SOAN:"communication",
  TAO_MAU_TRUYEN_THONG:"communication", SUA_MAU_TRUYEN_THONG:"communication",
  LUU_TRU_MAU_TRUYEN_THONG:"communication", KHOI_PHUC_MAU_TRUYEN_THONG:"communication",
  TAO_NOI_DUNG_TU_MAU:"communication", LUU_TRU_NOI_DUNG_TRUYEN_THONG:"communication",
  KHOI_PHUC_NOI_DUNG_TRUYEN_THONG:"communication", XEM_PHIEN_BAN_TRUYEN_THONG:"communication",
  CAP_NHAT_THONG_TIN:"public_info",
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED=new Set(["event_id","request_id","action","detail","module","entity_type","entity_id","before_data","after_data","reason"]);
export function isPlainObject(value: unknown): value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value) && (Object.getPrototypeOf(value)===Object.prototype || Object.getPrototypeOf(value)===null);
}
export function validateAuditBody(value: unknown): {ok:true; input:AuditInput}|{ok:false; error:string} {
  if (!isPlainObject(value)) return {ok:false,error:"Invalid request body"};
  for (const key of Object.keys(value)) if (!ALLOWED.has(key)) return {ok:false,error:"Unsupported field: "+key};
  const body=value as Record<string,unknown>;
  if (typeof body.event_id!=="string" || !UUID.test(body.event_id)) return {ok:false,error:"event_id must be a UUID"};
  if (body.request_id!=null && (typeof body.request_id!=="string" || !UUID.test(body.request_id))) return {ok:false,error:"request_id must be a UUID"};
  if (typeof body.action!=="string" || !Object.hasOwn(ACTION_MODULE,body.action)) return {ok:false,error:"Unsupported action"};
  if (body.module!==ACTION_MODULE[body.action]) return {ok:false,error:"Action/module mismatch"};
  for (const key of ["detail","entity_type","entity_id","reason"]) {
    const v=body[key];
    if (v!=null && typeof v!=="string") return {ok:false,error:key+" must be a string"};
  }
  const limits:Record<string,number>={detail:1000,entity_type:80,entity_id:200,reason:1000};
  for (const [key,max] of Object.entries(limits)) if (typeof body[key]==="string" && (body[key] as string).length>max) return {ok:false,error:key+" is too long"};
  for (const key of ["before_data","after_data"]) {
    const v=body[key];
    if (v!=null && !isPlainObject(v)) return {ok:false,error:key+" must be an object"};
    if (v!=null && JSON.stringify(v).length>8000) return {ok:false,error:key+" is too large"};
  }
  const input:AuditInput={
    event_id:body.event_id, request_id:(body.request_id as string|null|undefined)??null,
    action:body.action as string, detail:(body.detail as string|null|undefined)??null,
    module:body.module as string, entity_type:(body.entity_type as string|null|undefined)??null,
    entity_id:(body.entity_id as string|null|undefined)??null,
    before_data:(body.before_data as Record<string,unknown>|null|undefined)??null,
    after_data:(body.after_data as Record<string,unknown>|null|undefined)??null,
    reason:(body.reason as string|null|undefined)??null,
  };
  return {ok:true,input};
}
export function canonicalJson(value: unknown): string {
  if (value===null || typeof value!=="object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "["+value.map(canonicalJson).join(",")+"]";
  const obj=value as Record<string,unknown>;
  return "{"+Object.keys(obj).sort().map(k=>JSON.stringify(k)+":"+canonicalJson(obj[k])).join(",")+"}";
}
export function matchesExisting(existing: Record<string,unknown>, input:AuditInput, actorId:string): boolean {
  return existing.actor_user_id===actorId &&
    existing.action===input.action && (existing.detail??null)===input.detail &&
    existing.module===input.module && (existing.entity_type??null)===input.entity_type &&
    (existing.entity_id??null)===input.entity_id &&
    (existing.request_id??null)===input.request_id &&
    canonicalJson(existing.before_data??null)===canonicalJson(input.before_data) &&
    canonicalJson(existing.after_data??null)===canonicalJson(input.after_data) &&
    (existing.reason??null)===input.reason;
}
