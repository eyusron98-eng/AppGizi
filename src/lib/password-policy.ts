import { randomBytes } from "node:crypto";

export const MIN_PASSWORD_LENGTH = 8;

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "@#$%&*!?";
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

function pickChar(charset: string): string {
  // Ambil indeks acak bebas bias modulo untuk panjang charset kecil
  const maxUnbiased = Math.floor(256 / charset.length) * charset.length;
  let byte = randomBytes(1)[0];
  while (byte >= maxUnbiased) {
    byte = randomBytes(1)[0];
  }
  return charset[byte % charset.length];
}

/**
 * Membangkitkan kata sandi acak kriptografis unik per akun (tidak pernah memakai sandi tetap).
 */
export function generateSecurePassword(length = 14): string {
  const targetLength = Math.max(length, MIN_PASSWORD_LENGTH);
  const chars = [
    pickChar(UPPER),
    pickChar(LOWER),
    pickChar(DIGITS),
    pickChar(SYMBOLS),
  ];
  while (chars.length < targetLength) {
    chars.push(pickChar(ALL_CHARS));
  }
  // Fisher-Yates shuffle memakai randomBytes
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

/**
 * Validasi kata sandi baru saat ganti sandi pertama kali maupun pembaruan akun.
 */
export function validateNewPassword(
  newPassword: string,
  currentPassword?: string
): string | null {
  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter`;
  }
  if (currentPassword && newPassword === currentPassword) {
    return "Kata sandi baru harus berbeda dari kata sandi saat ini";
  }
  return null;
}

/**
 * Menentukan apakah proses berjalan di terminal lokal (bukan CI/Vercel/produksi),
 * sehingga kredensial awal hasil seed hanya boleh dicetak sekali di terminal lokal.
 */
export function isLocalInteractiveTerminal(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.VERCEL || env.CI || env.GITHUB_ACTIONS) return false;
  if (env.NODE_ENV === "production") return false;
  return true;
}

/**
 * Membaca JWT_SECRET wajib dari variabel lingkungan tanpa nilai fallback hardcoded.
 */
export function getJwtSecretFromEnv(
  env: Record<string, string | undefined> = process.env
): Uint8Array {
  const secret = String(env.JWT_SECRET || "").trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET belum dikonfigurasi dengan benar di variabel lingkungan (minimal 16 karakter)."
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Membaca ID folder induk Google Drive Menu wajib dari variabel lingkungan tanpa fallback hardcoded.
 */
export function getDriveRootFolderIdFromEnv(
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
