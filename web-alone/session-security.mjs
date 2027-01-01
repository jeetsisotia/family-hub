/** An account lifetime, including sign-out/sign-in to the same account. The active credential belongs to this account lifetime. */
export function createAccountSession(authenticatedUid = null) {
  let uid = null, generation = 0, key = "", freeTierConfirmed = false, credentialGeneration = 0, revision = "";
  const ownerMatches = () => !authenticatedUid || authenticatedUid() === uid;
  return {
    begin(nextUid) {
      if (nextUid !== uid) { key = ""; freeTierConfirmed = false; revision = ""; credentialGeneration++; }
      uid = nextUid || null;
      generation++;
      return this.capture();
    },
    capture() { return Object.freeze({ uid, generation }); },
    isCurrent(session) { return !!uid && session?.uid === uid && session.generation === generation && ownerMatches(); },
    getKey() { return uid && ownerMatches() ? key : ""; },
    getCloudKey() { return freeTierConfirmed ? this.getKey() : ""; },
    captureCloud() { return Object.freeze({ ...this.capture(), credentialGeneration, revision, key: this.getCloudKey() }); },
    isCloudCurrent(request) {
      return !!request?.key && this.isCurrent(request) && request.credentialGeneration === credentialGeneration && request.revision === revision && this.getCloudKey() === request.key;
    },
    setKey(value, confirmed = false, storedRevision = "") {
      if (!uid || !ownerMatches()) throw new Error("Sign in before adding an API key");
      key = String(value || "").trim();
      freeTierConfirmed = !!key && confirmed === true;
      revision = String(storedRevision || "");
      credentialGeneration++;
    }
  };
}

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const VOICE_TYPES = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/3gpp", "audio/aac"]);

/** Sender-supplied attachment metadata must never turn a same-origin Blob into an HTML/SVG document. */
export function attachmentMime(attachment) {
  const mime = String(attachment?.mime || "").split(";")[0].trim().toLowerCase();
  if (attachment?.kind === "photo") {
    if (!PHOTO_TYPES.has(mime)) throw new Error("This image format cannot be previewed safely");
    return mime;
  }
  if (attachment?.kind === "voice") {
    if (!VOICE_TYPES.has(mime)) throw new Error("This audio format cannot be played safely");
    return mime;
  }
  // All other files are downloads, never active documents in the application origin.
  return "application/octet-stream";
}

export function attachmentPartCount(attachment, maxParts = 8) {
  const count = Number(attachment?.parts ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > maxParts ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(attachment?.id || ""))) {
    throw new Error("Invalid attachment metadata");
  }
  return count;
}

export function mediaCacheKey(uid, familyId, fileId) {
  return JSON.stringify([uid || "", familyId || "", fileId || ""]);
}
