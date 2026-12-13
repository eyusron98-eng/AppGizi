import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { SignJWT, importPKCS8 } from "jose";
import { prisma } from "@/lib/prisma";
import { parseServiceAccountFromEnv } from "@/lib/google-cli";
import { nowTimestamp } from "./constants";

const execFileAsync = promisify(execFile);

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_RW_SCOPE = "https://www.googleapis.com/auth/drive";

let cachedRwToken: { token: string; expiresAt: number } | null = null;
const memAssetCache = new Map<string, string>();

async function getDriveRwAccessToken(): Promise<string | null> {
  const creds = parseServiceAccountFromEnv();
  if (!creds) return null;
  const now = Date.now();
  if (cachedRwToken && cachedRwToken.expiresAt > now + 60_000) {
    return cachedRwToken.token;
  }
  const key = await importPKCS8(creds.privateKey, "RS256");
  const assertion = await new SignJWT({ scope: DRIVE_RW_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(creds.clientEmail)
    .setSubject(creds.clientEmail)
    .setAudience(GOOGLE_TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`Autentikasi Google Drive Service Account gagal (${res.status})`);
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cachedRwToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

/**
 * Berkas keuangan (bukti, kuitansi, arsip kwitansi) memuat nama dan rekening penerima.
 * Bawaan: privat, dibuka lewat /api/keuangan/berkas/[id]. Setel KEUANGAN_BERKAS_PUBLIK=1
 * hanya bila tautan di LPDH memang harus bisa dibuka pihak luar tanpa login.
 */
export function berkasKeuanganPublik(): boolean {
  return process.env.KEUANGAN_BERKAS_PUBLIK === "1";
}

export async function uploadToGoogleDrive(opts: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  folderId?: string;
  shareAnyone?: boolean;
}): Promise<{ id: string; url: string }> {
  const folderId = (opts.folderId ?? process.env.GOOGLE_DRIVE_KEUANGAN_FOLDER_ID ?? "").trim();

  // Mode 1: Google Service Account (Vercel / VPS)
  const saToken = await getDriveRwAccessToken();
  if (saToken) {
    const boundary = "mbg_fin_" + crypto.randomBytes(12).toString("hex");
    const meta: Record<string, unknown> = {
      name: opts.fileName,
      mimeType: opts.mimeType,
    };
    if (folderId) meta.parents = [folderId];

    const headPart = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${opts.mimeType}\r\n\r\n`,
      "utf8"
    );
    const tailPart = Buffer.from(`\r\n--${boundary}--`, "utf8");
    const body = Buffer.concat([headPart, opts.buffer, tailPart]);

    const res = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${saToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );
    if (!res.ok) {
      throw new Error(`Upload ke Google Drive gagal (${res.status}): ${await res.text()}`);
    }
    const created = (await res.json()) as { id: string; webViewLink?: string };
    if (opts.shareAnyone) {
      await fetch(`https://www.googleapis.com/drive/v3/files/${created.id}/permissions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${saToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: "reader", type: "anyone" }),
      }).catch(() => {});
    }
    return {
      id: created.id,
      url: created.webViewLink || `https://drive.google.com/file/d/${created.id}/view`,
    };
  }

  // Mode 2: Local gdrive CLI (VM / OAuth plugin terhubung)
  const safeName = opts.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const tmpFile = path.join(os.tmpdir(), `${Date.now()}_${safeName}`);
  await fs.writeFile(tmpFile, opts.buffer);
  try {
    const args = ["mutate", "upload", tmpFile, "--mime-type", opts.mimeType, "--json"];
    if (folderId) args.push("--parent", folderId);
    const { stdout } = await execFileAsync("gdrive", args, { maxBuffer: 8 * 1024 * 1024 });
    let id = "";
    try {
      const parsed = JSON.parse(stdout) as { id?: string; fileId?: string; webViewLink?: string };
      id = parsed.id || parsed.fileId || "";
    } catch {
      const m = stdout.match(/\b([a-zA-Z0-9_-]{20,})\b/);
      if (m) id = m[1];
    }
    if (!id) throw new Error("Upload Drive selesai namun ID file tidak terbaca");
    return {
      id,
      url: `https://drive.google.com/file/d/${id}/view`,
    };
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

export async function downloadDriveFileAsDataUrl(
  fileId: string,
  fallbackMime = "image/png"
): Promise<string | null> {
  if (!fileId) return null;
  try {
    const saToken = await getDriveRwAccessToken();
    if (saToken) {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        { headers: { Authorization: `Bearer ${saToken}` } }
      );
      if (!res.ok) return null;
      const mime = res.headers.get("content-type") || fallbackMime;
      const buf = Buffer.from(await res.arrayBuffer());
      return `data:${mime};base64,${buf.toString("base64")}`;
    }

    const tmpOut = path.join(os.tmpdir(), `dl_${fileId}_${Date.now()}`);
    try {
      await execFileAsync("gdrive", ["readonly", "download", fileId, "--out", tmpOut], {
        maxBuffer: 16 * 1024 * 1024,
      });
      const buf = await fs.readFile(tmpOut);
      return `data:${fallbackMime};base64,${buf.toString("base64")}`;
    } finally {
      await fs.unlink(tmpOut).catch(() => {});
    }
  } catch {
    return null;
  }
}

/**
 * Unduh berkas Drive memakai Service Account, untuk disajikan lewat rute terautentikasi
 * (/api/keuangan/berkas/[id]) sebagai ganti tautan "siapa saja yang punya link".
 * thumb=true: untuk berkas non-gambar (PDF/HTML), kembalikan gambar pratinjau bila ada.
 */
export async function downloadDriveFile(
  fileId: string,
  thumb = false
): Promise<{ buf: Buffer; mime: string; name: string } | null> {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return null;
  try {
    const saToken = await getDriveRwAccessToken();
    if (saToken) {
      const auth = { Authorization: `Bearer ${saToken}` };
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?fields=name,mimeType,thumbnailLink&supportsAllDrives=true`,
        { headers: auth }
      );
      if (!metaRes.ok) return null;
      const meta = (await metaRes.json()) as { name?: string; mimeType?: string; thumbnailLink?: string };
      const mime = meta.mimeType || "application/octet-stream";
      if (thumb && !mime.startsWith("image/") && meta.thumbnailLink) {
        const t = await fetch(meta.thumbnailLink.replace(/=s\d+$/, "=s1000"), { headers: auth });
        if (t.ok) {
          return {
            buf: Buffer.from(await t.arrayBuffer()),
            mime: t.headers.get("content-type") || "image/png",
            name: meta.name || fileId,
          };
        }
      }
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`,
        { headers: auth }
      );
      if (!res.ok) return null;
      return { buf: Buffer.from(await res.arrayBuffer()), mime, name: meta.name || fileId };
    }
    const dataUrl = await downloadDriveFileAsDataUrl(fileId, "application/octet-stream");
    if (!dataUrl) return null;
    const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
    if (!m) return null;
    return { buf: Buffer.from(m[2], "base64"), mime: m[1], name: fileId };
  } catch {
    return null;
  }
}

/**
 * Hybrid Asset Cache (TTD & Logo Kop):
 * - File master tetap di Google Drive
 * - Data URL di-cache di memori + tabel PostgreSQL FinAsset sehingga cetak/tampil instan (< 20ms)
 */
export async function getAssetDataUrl(key: string): Promise<string | null> {
  if (!key) return null;
  const cached = memAssetCache.get(key);
  if (cached) return cached;

  const rec = await prisma.finAsset.findUnique({ where: { key } });
  if (!rec) return null;
  if (rec.dataUrl) {
    memAssetCache.set(key, rec.dataUrl);
    return rec.dataUrl;
  }
  if (!rec.driveFileId) return null;

  const dataUrl = await downloadDriveFileAsDataUrl(rec.driveFileId, rec.mimeType || "image/png");
  if (dataUrl) {
    memAssetCache.set(key, dataUrl);
    await prisma.finAsset
      .update({ where: { key }, data: { dataUrl } })
      .catch(() => {});
  }
  return dataUrl;
}

export async function getAssetBatch(keys: string[]): Promise<Record<string, string | null>> {
  const uniq = [...new Set(keys.filter(Boolean))];
  const out: Record<string, string | null> = {};
  if (!uniq.length) return out;

  const missing: string[] = [];
  for (const k of uniq) {
    const hit = memAssetCache.get(k);
    if (hit !== undefined) out[k] = hit;
    else missing.push(k);
  }
  if (!missing.length) return out;

  const rows = await prisma.finAsset.findMany({ where: { key: { in: missing } } });
  const rowMap = new Map(rows.map((r) => [r.key, r]));

  await Promise.all(
    missing.map(async (k) => {
      const rec = rowMap.get(k);
      if (!rec) {
        out[k] = null;
        return;
      }
      if (rec.dataUrl) {
        memAssetCache.set(k, rec.dataUrl);
        out[k] = rec.dataUrl;
        return;
      }
      if (!rec.driveFileId) {
        out[k] = null;
        return;
      }
      const dataUrl = await downloadDriveFileAsDataUrl(rec.driveFileId, rec.mimeType || "image/png");
      if (dataUrl) {
        memAssetCache.set(k, dataUrl);
        await prisma.finAsset.update({ where: { key: k }, data: { dataUrl } }).catch(() => {});
      }
      out[k] = dataUrl;
    })
  );

  return out;
}

export async function getExistingAssetKeys(prefix?: string): Promise<Set<string>> {
  const rows = await prisma.finAsset.findMany({
    where: prefix ? { key: { startsWith: prefix } } : undefined,
    select: { key: true },
  });
  return new Set(rows.map((r) => r.key));
}

export async function saveAssetToDriveAndCache(opts: {
  key: string;
  base64Raw: string;
  fileName: string;
  mimeType?: string;
  userId: string;
}): Promise<{ driveFileId: string }> {
  const mime = opts.mimeType || "image/png";
  const cleanB64 = opts.base64Raw.replace(/^data:[^,]*,/, "");
  const buf = Buffer.from(cleanB64, "base64");
  const dataUrl = `data:${mime};base64,${cleanB64}`;

  // Upload ke Google Drive (jika koneksi Drive aktif); tetap cache lokal di PostgreSQL agar cepat
  let driveFileId = "";
  try {
    const uploaded = await uploadToGoogleDrive({
      buffer: buf,
      fileName: opts.fileName,
      mimeType: mime,
      folderId: "", // TTD/Logo privat di root Drive pemilik (sama seperti Apps Script)
      shareAnyone: false,
    });
    driveFileId = uploaded.id;
  } catch (err) {
    console.warn(`[FinAsset] Upload Drive dilewati untuk ${opts.key}:`, (err as Error).message);
  }

  await prisma.finAsset.upsert({
    where: { key: opts.key },
    update: {
      driveFileId: driveFileId || undefined,
      mimeType: mime,
      dataUrl,
      updatedAt: nowTimestamp(),
      updatedBy: opts.userId,
    },
    create: {
      key: opts.key,
      driveFileId,
      mimeType: mime,
      dataUrl,
      updatedAt: nowTimestamp(),
      updatedBy: opts.userId,
    },
  });
  memAssetCache.set(opts.key, dataUrl);
  return { driveFileId };
}

export async function deleteAssetFromCache(key: string): Promise<void> {
  memAssetCache.delete(key);
  await prisma.finAsset.deleteMany({ where: { key } });
}
