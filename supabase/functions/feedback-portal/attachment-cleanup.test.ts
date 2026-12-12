import { removeFeedbackAttachmentObjects, type FeedbackStorage } from "./attachment-cleanup.ts";
const feedbackId="a2800000-0000-4000-8000-000000000001";
const path1=feedbackId+"/attachment-1.jpg";
const path2=feedbackId+"/attachment-2.png";
function assert(ok:unknown,message:string):asserts ok { if(!ok) throw new Error(message); }
function fakeStorage(listed:string[],listError:unknown=null,removeError:unknown=null) {
  const calls={listed:"",removed:[] as string[]};
  const storage:FeedbackStorage={from(bucket:string){
    assert(bucket==="feedback-attachments","Unexpected bucket.");
    return {
      async list(path:string){calls.listed=path;return {data:listed.map(name=>({name})),error:listError};},
      async remove(paths:string[]){calls.removed=[...paths];return {data:null,error:removeError};}
    };
  }};
  return {storage,calls};
}
Deno.test("cleanup removes only existing objects in the feedback folder",async()=>{
  const f=fakeStorage(["attachment-1.jpg","attachment-2.png"]);
  const r=await removeFeedbackAttachmentObjects(f.storage,feedbackId,[path1,path2]);
  assert(r.removed===2&&r.alreadyMissing===0,"Expected two removals.");
  assert(f.calls.removed.join("|")===[path1,path2].join("|"),"Unexpected remove paths.");
});
Deno.test("cleanup retry treats already-missing objects as complete",async()=>{
  const f=fakeStorage(["attachment-2.png"]);
  const r=await removeFeedbackAttachmentObjects(f.storage,feedbackId,[path1,path2]);
  assert(r.removed===1&&r.alreadyMissing===1,"Expected one existing and one missing object.");
  assert(f.calls.removed.join("|")===path2,"Retry must remove only the remaining object.");
});
Deno.test("cleanup fails closed when Storage listing fails",async()=>{
  const f=fakeStorage(["attachment-1.jpg"],new Error("list failed"));
  let failed=false;try{await removeFeedbackAttachmentObjects(f.storage,feedbackId,[path1]);}catch{failed=true;}
  assert(failed,"Expected listing failure.");assert(f.calls.removed.length===0,"Must not remove without listing.");
});
Deno.test("cleanup reports Storage remove errors for retry",async()=>{
  const f=fakeStorage(["attachment-1.jpg"],null,new Error("remove failed"));
  let failed=false;try{await removeFeedbackAttachmentObjects(f.storage,feedbackId,[path1]);}catch{failed=true;}
  assert(failed,"Expected remove failure.");
});
Deno.test("cleanup rejects paths outside the feedback folder before Storage access",async()=>{
  const f=fakeStorage(["attachment-1.jpg"]);
  let failed=false;try{await removeFeedbackAttachmentObjects(f.storage,feedbackId,["other/attachment-1.jpg"]);}catch{failed=true;}
  assert(failed,"Expected path validation failure.");assert(f.calls.listed==="","Invalid path reached Storage.");
});
