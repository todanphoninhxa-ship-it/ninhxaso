export type FeedbackStorage = {
  from(bucket: string): {
    list(path: string, options: { limit: number }): Promise<{ data: Array<{ name?: string }> | null; error: unknown }>;
    remove(paths: string[]): Promise<{ data: unknown; error: unknown }>;
  };
};

/** List first so a retry after an interrupted acknowledgement treats missing objects as complete. */
export async function removeFeedbackAttachmentObjects(storage: FeedbackStorage, feedbackId: string, paths: string[]) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(feedbackId)) {
    throw new Error("Invalid feedback identifier for attachment cleanup.");
  }
  if (!Array.isArray(paths) || paths.length < 1 || paths.length > 3) throw new Error("Invalid attachment cleanup path count.");
  const prefix=feedbackId+"/";
  const safePaths=[...new Set(paths)];
  for (const path of safePaths) {
    if (typeof path!=="string" || !path.startsWith(prefix)) throw new Error("Attachment path does not belong to the feedback.");
    const filename=path.slice(prefix.length);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(filename) || filename==="." || filename==="..") {
      throw new Error("Attachment path is not a safe direct-child object.");
    }
  }
  const bucket=storage.from("feedback-attachments");
  const {data,error}=await bucket.list(feedbackId,{limit:100});
  if(error) throw new Error("Could not inspect feedback attachments before cleanup.");
  const existing=new Set((data||[]).filter(x=>typeof x?.name==="string").map(x=>prefix+x.name));
  const toRemove=safePaths.filter(path=>existing.has(path));
  const alreadyMissing=safePaths.length-toRemove.length;
  if(!toRemove.length) return {removed:0,alreadyMissing};
  const {error:removeError}=await bucket.remove(toRemove);
  if(removeError) throw new Error("Storage rejected feedback attachment cleanup.");
  return {removed:toRemove.length,alreadyMissing};
}
