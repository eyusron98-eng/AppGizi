import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEFAULT_DRIVE_ROOT_FOLDER_ID =
  process.env.GOOGLE_DRIVE_MENU_FOLDER_ID || "1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG";

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{5,120}$/;

export function assertValidDriveId(id: string): string {
  const clean = id.trim();
  if (!DRIVE_ID_REGEX.test(clean)) {
    throw new Error("Format Google Drive / Spreadsheet ID tidak valid");
  }
  return clean;
}

export async function runGdriveJson<T = unknown>(args: string[]): Promise<T> {
  const { stdout } = await execFileAsync("gdrive", [...args, "--json"], {
    timeout: 25000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(stdout) as T;
}

export async function runGsheetsJson<T = unknown>(args: string[]): Promise<T> {
  const { stdout } = await execFileAsync("gsheets", [...args, "--json"], {
    timeout: 25000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(stdout) as T;
}
