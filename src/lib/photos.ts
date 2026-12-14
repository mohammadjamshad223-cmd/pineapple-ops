import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const PHOTO_BUCKET = "photos";

/** Signed, short-lived URLs for photo paths. Call only after the user's access was checked via RLS. */
export async function signPhotoPaths(paths: (string | null | undefined)[], seconds = 3600) {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  const out: Record<string, string> = {};
  if (!unique.length) return out;
  const admin = createAdminClient();
  for (let i = 0; i < unique.length; i += 100) {
    const { data } = await admin.storage.from(PHOTO_BUCKET).createSignedUrls(unique.slice(i, i + 100), seconds);
    for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  }
  return out;
}

/** 64-bit difference hash: near-identical images give near-identical hashes (reused photo detection). */
async function dhash(img: Buffer) {
  const px = await sharp(img).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? "1" : "0";
  return BigInt("0b" + bits).toString(16).padStart(16, "0");
}

/** Normalize + compress an uploaded photo. Returns JPEG bytes and fingerprints. */
export async function processPhoto(input: Buffer) {
  const img = await sharp(input, { failOn: "error" })
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return {
    bytes: img.data,
    width: img.info.width,
    height: img.info.height,
    size: img.data.length,
    sha256: createHash("sha256").update(img.data).digest("hex"),
    dhash: await dhash(img.data),
  };
}

export async function uploadPhoto(path: string, bytes: Buffer) {
  const admin = createAdminClient();
  const { error } = await admin.storage.from(PHOTO_BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(`storage upload failed (${error.message})`);
}

export async function removePhotos(paths: string[]) {
  if (!paths.length) return;
  const admin = createAdminClient();
  await admin.storage.from(PHOTO_BUCKET).remove(paths);
}
