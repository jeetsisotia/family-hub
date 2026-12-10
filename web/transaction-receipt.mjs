import { outputSize, PHOTO_LIMIT_BYTES, validatePhoto } from "./local-tools.mjs";

const allowedPhoto = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_RECEIPT_EDGE = 1440;

export function receiptKey(uid, familyId, personal, id) {
  if (!uid || !id || (!personal && !familyId)) throw new Error("This transaction has no active account or space.");
  return JSON.stringify([uid, personal ? "personal" : familyId, personal, id]);
}

async function receiptStorage(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("sarah-transaction-receipts", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("receipts");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("receipts", mode);
      const request = operation(tx.objectStore("receipts"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || request.error || new Error("Receipt storage was interrupted."));
    });
  } finally {
    db.close();
  }
}

const receiptData = key => new TextEncoder().encode(key);

export async function saveReceipt(key, file, isCurrent) {
  if (!file || !allowedPhoto.has(file.type) || file.size <= 0 || file.size > PHOTO_LIMIT_BYTES) {
    throw new Error("Choose a JPEG, PNG or WebP image under 15 MB.");
  }
  const image = await createImageBitmap(file);
  let encoded;
  try {
    validatePhoto(file, image.width, image.height);
    const size = outputSize(image.width, image.height, {}, MAX_RECEIPT_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image processing is unavailable.");
    context.fillStyle = "white";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    encoded = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.83));
    if (!encoded) throw new Error("Could not read this picture.");
  } finally {
    image.close();
  }
  const keyObject = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: receiptData(key) },
    keyObject, await encoded.arrayBuffer());
  await receiptStorage("readwrite", store => {
    if (!isCurrent()) throw new Error("The account or transaction changed.");
    return store.put({ keyObject, iv, ciphertext }, key);
  });
  return encoded;
}

export async function loadReceipt(key) {
  const saved = await receiptStorage("readonly", store => store.get(key));
  if (!saved) return null;
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: saved.iv, additionalData: receiptData(key) },
    saved.keyObject, saved.ciphertext);
  return new Blob([bytes], { type: "image/jpeg" });
}

export function removeReceipt(key, isCurrent) {
  return receiptStorage("readwrite", store => {
    if (!isCurrent()) throw new Error("The account or transaction changed.");
    return store.delete(key);
  });
}
