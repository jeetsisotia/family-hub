// Local-only chat media checks; no network or device access.
export const SAFE_VIDEO_TYPES = new Set(["video/mp4", "video/webm"]);
export function safeChatVideoMime(attachment) {
  const mime = String(attachment?.mime || "").trim().toLowerCase();
  return attachment?.kind === "file" && SAFE_VIDEO_TYPES.has(mime) ? mime : null;
}
export function chatFileProblem(file, maxBytes) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) return "Choose a non-empty file";
  if (file.size > maxBytes) return "File is too large for free family chat";
  if (String(file.type || "").toLowerCase() === "image/svg+xml") return "SVG images are not supported in family chat";
  return "";
}
