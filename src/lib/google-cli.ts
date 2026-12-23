import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { SignJWT, importPKCS8 } from "jose";

const execFileAsync = promisify(execFile);

export function getDefaultDriveRootFolderId(
  env: Record<string, string | undefined> = process.env
): string {
  const id = String(env.GOOGLE_DRIVE_MENU_FOLDER_ID || "").trim();
  if (!id) {
    throw new Error(
      "GOOGLE_DRIVE_MENU_FOLDER_ID belum diatur di variabel lingkungan."
    );
  }
  return id;
}

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{5,120}$/;
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
].join(" ");

export interface DriveEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

export interface SheetTabMeta {
  id: number;
  title: string;
}

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

export function assertValidDriveId(id: string): string {
  const clean = id.trim();
  if (!DRIVE_ID_REGEX.test(clean)) {
    throw new Error("Format Google Drive / Spreadsheet ID tidak valid");
  }
  return clean;
}

/**
 * Membaca kredensial Google Service Account dari ENV:
 * - Mendukung GOOGLE_SERVICE_ACCOUNT_JSON (seluruh JSON string atau Base64)
 * - Atau pasangan GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
 */
export function parseServiceAccountFromEnv(
  env: Record<string, string | undefined> = process.env
): ServiceAccountCredentials | null {
  const jsonRaw = env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (jsonRaw) {
    try {
      const decoded = jsonRaw.startsWith("{")
        ? jsonRaw
        : Buffer.from(jsonRaw, "base64").toString("utf8");
      const parsed = JSON.parse(decoded) as {
        client_email?: string;
        private_key?: string;
      };
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email.trim(),
          privateKey: parsed.private_key.replace(/\\n/g, "\n"),
        };
      }
    } catch {
      throw new Error("Format GOOGLE_SERVICE_ACCOUNT_JSON tidak valid");
    }
  }

  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const key = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (email && key) {
    return {
      clientEmail: email,
      privateKey: key.replace(/^"|"$/g, "").replace(/\\n/g, "\n"),
    };
  }

  return null;
}

export function getGoogleAuthMode(): "service_account" | "api_key" | "local_cli" {
  if (parseServiceAccountFromEnv()) return "service_account";
  if (process.env.GOOGLE_API_KEY?.trim()) return "api_key";
  return "local_cli";
}

async function getServiceAccountAccessToken(
  creds: ServiceAccountCredentials
): Promise<string> {
  const now = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAt > now + 60_000) {
    return cachedAccessToken.token;
  }

  const key = await importPKCS8(creds.privateKey, "RS256");
  const assertion = await new SignJWT({ scope: GOOGLE_SCOPES })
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
    const errText = await res.text();
    throw new Error(`Autentikasi Google Service Account gagal (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: now + ((data.expires_in || 3600) - 120) * 1000,
  };
  return data.access_token;
}

async function runGdriveCliJson<T = unknown>(args: string[]): Promise<T> {
  const { stdout } = await execFileAsync("gdrive", [...args, "--json"], {
    timeout: 25000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(stdout) as T;
}

async function runGsheetsCliJson<T = unknown>(args: string[]): Promise<T> {
  const { stdout } = await execFileAsync("gsheets", [...args, "--json"], {
    timeout: 25000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(stdout) as T;
}

/**
 * Daftar file/folder dalam folder Google Drive (otomatis pakai Service Account REST API,
 * GOOGLE_API_KEY, atau fallback ke gdrive CLI di lingkungan preview lokal).
 */
export async function listDriveEntries(
  folderId: string,
  maxItems = 60
): Promise<DriveEntry[]> {
  const safeId = assertValidDriveId(folderId);
  const creds = parseServiceAccountFromEnv();
  const apiKey = process.env.GOOGLE_API_KEY?.trim();

  if (creds || apiKey) {
    const params = new URLSearchParams({
      q: `'${safeId}' in parents and trashed = false`,
      fields: "files(id,name,mimeType,modifiedTime)",
      pageSize: String(Math.min(100, Math.max(10, maxItems))),
      orderBy: "modifiedTime desc",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    const headers: Record<string, string> = {};
    if (creds) {
      headers.Authorization = `Bearer ${await getServiceAccountAccessToken(creds)}`;
    } else if (apiKey) {
      params.set("key", apiKey);
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers,
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(
        creds
          ? `Google Drive API error (${res.status}). Pastikan folder Drive sudah di-share (Viewer) ke ${creds.clientEmail}. Detail: ${errBody}`
          : `Google Drive API error (${res.status}). Pastikan folder Drive disetel "Siapa saja yang memiliki link (Pelihat)". Detail: ${errBody}`
      );
    }

    const data = (await res.json()) as { files?: DriveEntry[] };
    return data.files || [];
  }

  return runGdriveCliJson<DriveEntry[]>([
    "readonly",
    "ls",
    safeId,
    "--max",
    String(maxItems),
  ]);
}

/**
 * Daftar seluruh tab/worksheet dalam sebuah Google Spreadsheet.
 */
export async function listSpreadsheetTabs(
  spreadsheetId: string
): Promise<SheetTabMeta[]> {
  const safeId = assertValidDriveId(spreadsheetId);
  const creds = parseServiceAccountFromEnv();
  const apiKey = process.env.GOOGLE_API_KEY?.trim();

  if (creds || apiKey) {
    const params = new URLSearchParams({
      fields: "sheets.properties(sheetId,title)",
    });
    const headers: Record<string, string> = {};
    if (creds) {
      headers.Authorization = `Bearer ${await getServiceAccountAccessToken(creds)}`;
    } else if (apiKey) {
      params.set("key", apiKey);
    }

    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?${params.toString()}`,
      { headers, cache: "no-store" }
    );

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Google Sheets API error (${res.status}): ${errBody}`);
    }

    const data = (await res.json()) as {
      sheets?: { properties?: { sheetId?: number; title?: string } }[];
    };

    return (data.sheets || []).map((s, idx) => ({
      id: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
    }));
  }

  return runGsheetsCliJson<SheetTabMeta[]>(["readonly", "list-sheets", safeId]);
}

/**
 * Membaca range 2D dari sebuah tab Google Spreadsheet.
 */
export async function readSpreadsheetRange(
  spreadsheetId: string,
  range: string
): Promise<string[][]> {
  const safeId = assertValidDriveId(spreadsheetId);
  const creds = parseServiceAccountFromEnv();
  const apiKey = process.env.GOOGLE_API_KEY?.trim();

  if (creds || apiKey) {
    const params = new URLSearchParams({
      valueRenderOption: "FORMATTED_VALUE",
    });
    const headers: Record<string, string> = {};
    if (creds) {
      headers.Authorization = `Bearer ${await getServiceAccountAccessToken(creds)}`;
    } else if (apiKey) {
      params.set("key", apiKey);
    }

    const encodedRange = encodeURIComponent(range);
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodedRange}?${params.toString()}`,
      { headers, cache: "no-store" }
    );

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gagal membaca range Sheets (${res.status}): ${errBody}`);
    }

    const data = (await res.json()) as { values?: string[][] };
    return data.values || [];
  }

  const rows = await runGsheetsCliJson<string[][]>(["readonly", "read", safeId, range]);
  return Array.isArray(rows) ? rows : [];
}

/**
 * Membaca banyak range (multi-tab) sekaligus dalam 1 panggilan HTTP Google Sheets batchGet.
 * Sangat cepat untuk verifikasi massal periode menu di Vercel.
 */
export async function readSpreadsheetRangesBatch(
  spreadsheetId: string,
  ranges: string[]
): Promise<string[][][]> {
  if (ranges.length === 0) return [];
  const safeId = assertValidDriveId(spreadsheetId);
  const creds = parseServiceAccountFromEnv();
  const apiKey = process.env.GOOGLE_API_KEY?.trim();

  if (creds || apiKey) {
    const params = new URLSearchParams();
    params.set("valueRenderOption", "FORMATTED_VALUE");
    for (const r of ranges) {
      params.append("ranges", r);
    }
    const headers: Record<string, string> = {};
    if (creds) {
      headers.Authorization = `Bearer ${await getServiceAccountAccessToken(creds)}`;
    } else if (apiKey) {
      params.set("key", apiKey);
    }

    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values:batchGet?${params.toString()}`,
      { headers, cache: "no-store" }
    );

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gagal batchGet Sheets (${res.status}): ${errBody}`);
    }

    const data = (await res.json()) as {
      valueRanges?: { values?: string[][] }[];
    };
    const vr = data.valueRanges || [];
    return ranges.map((_, idx) => vr[idx]?.values || []);
  }

  // Fallback CLI lokal: baca paralel bertahap (maks 4 bersamaan)
  const results: string[][][] = new Array(ranges.length).fill([]);
  const chunkSize = 4;
  for (let i = 0; i < ranges.length; i += chunkSize) {
    const chunk = ranges.slice(i, i + chunkSize);
    const chunkRes = await Promise.all(
      chunk.map((r) =>
        readSpreadsheetRange(safeId, r).catch(() => [] as string[][])
      )
    );
    chunkRes.forEach((rows, offset) => {
      results[i + offset] = rows;
    });
  }
  return results;
}
