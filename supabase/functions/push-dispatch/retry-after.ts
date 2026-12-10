export function getRetryAfterSeconds(error: unknown, nowMs = Date.now()): number | null {
  const headers = (error as { headers?: Headers | Record<string, string> } | null)?.headers;
  let raw: string | null = null;

  if (headers instanceof Headers) {
    raw = headers.get("retry-after");
  } else if (headers && typeof headers === "object") {
    const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === "retry-after");
    raw = entry ? String(entry[1]) : null;
  }

  if (raw === null || raw.trim() === "") return null;
  const trimmed = raw.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) {
    if (seconds < 0) return null;
    return Math.min(2_592_000, Math.ceil(seconds));
  }

  const retryAt = Date.parse(trimmed);
  if (!Number.isFinite(retryAt)) return null;
  return Math.min(2_592_000, Math.max(0, Math.ceil((retryAt - nowMs) / 1000)));
}
