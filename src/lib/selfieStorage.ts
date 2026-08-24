import crypto from "crypto";
import { get, put } from "@vercel/blob";

/** Where a check-in selfie ends up. Vercel Blob in any real deployment; when no
 * blob token is configured (local dev), the image is inlined as a data URL so
 * the whole check-in flow stays testable without cloud storage. The data-URL
 * path is dev-only by design — it puts ~50KB of base64 in a Postgres row, which
 * is fine for a handful of test punches and wrong for a year of real ones.
 *
 * The store is PRIVATE: these are photographs of employees, so there is no URL
 * that works without going through this app. Nothing ever hands a blob URL to a
 * browser — images are streamed back through /api/attendance/selfie/[id], which
 * checks the caller's attendance.view permission first. */

const MAX_SIZE_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function blobConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export interface SelfieUploadResult {
  ok: boolean;
  url?: string;
  error?: string;
}

export async function storeSelfie(file: File, branchCode: string): Promise<SelfieUploadResult> {
  if (!ALLOWED_TYPES.has(file.type)) return { ok: false, error: "ไฟล์รูปไม่ถูกต้อง" };
  if (file.size > MAX_SIZE_BYTES) return { ok: false, error: "รูปมีขนาดใหญ่เกินไป" };

  // Foldered by branch and month so a year of punches stays browsable in the
  // Vercel Blob UI, and so one branch's images can be pruned independently.
  const now = new Date();
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const key = `checkin/${branchCode}/${month}/${crypto.randomUUID()}.${ext}`;

  if (!blobConfigured()) {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    console.warn("[selfie] BLOB_READ_WRITE_TOKEN not set — storing the selfie inline as a data URL (dev only)");
    return { ok: true, url: `data:${file.type};base64,${base64}` };
  }

  try {
    const blob = await put(key, file, { access: "private", contentType: file.type });
    return { ok: true, url: blob.url };
  } catch (error) {
    console.error("[selfie] blob upload failed", error);
    return { ok: false, error: "อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่" };
  }
}

/** Fetch a stored selfie for streaming back to an authorised viewer. Handles
 * both shapes a BranchCheckIn.selfieUrl can hold: a private blob URL, and the
 * inline data URL the local-dev fallback produces. */
export async function readSelfie(
  selfieUrl: string
): Promise<{ body: ReadableStream | Buffer; contentType: string } | null> {
  if (selfieUrl.startsWith("data:")) {
    const match = /^data:([^;]+);base64,(.*)$/s.exec(selfieUrl);
    if (!match) return null;
    return { body: Buffer.from(match[2], "base64"), contentType: match[1] };
  }

  try {
    const result = await get(selfieUrl, { access: "private" });
    if (!result?.stream) return null;
    return {
      body: result.stream,
      contentType: result.blob?.contentType ?? "image/jpeg",
    };
  } catch (error) {
    console.error("[selfie] blob read failed", error);
    return null;
  }
}
