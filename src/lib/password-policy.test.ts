import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  generateSecurePassword,
  getDriveRootFolderIdFromEnv,
  getJwtSecretFromEnv,
  isLocalInteractiveTerminal,
  MIN_PASSWORD_LENGTH,
  validateNewPassword,
} from "./password-policy";

const ROOT = path.resolve(process.cwd());

describe("Kebijakan Kata Sandi & Keamanan Konfigurasi AppGizi", () => {
  it("membangkitkan kata sandi acak unik per akun dengan panjang & kompleksitas memadai", () => {
    const generated = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const pw = generateSecurePassword(14);
      assert.ok(pw.length >= 14);
      assert.ok(/[A-Z]/.test(pw), "harus mengandung huruf besar");
      assert.ok(/[a-z]/.test(pw), "harus mengandung huruf kecil");
      assert.ok(/[0-9]/.test(pw), "harus mengandung angka");
      assert.ok(/[@#$%&*!?]/.test(pw), "harus mengandung simbol");
      generated.add(pw);
    }
    assert.equal(generated.size, 12, "setiap akun wajib mendapat kata sandi acak berbeda");
  });

  it("menolak kata sandi baru yang terlalu pendek atau sama dengan kata sandi awal", () => {
    assert.ok(validateNewPassword("pendek", "SandiAwal#1"));
    assert.ok(validateNewPassword("SandiSama#1", "SandiSama#1"));
    assert.equal(validateNewPassword("SandiBaru#99", "SandiAwal#1"), null);
    assert.ok(MIN_PASSWORD_LENGTH >= 8);
  });

  it("hanya mengizinkan cetak kredensial seed di terminal lokal (bukan CI/Vercel/produksi)", () => {
    assert.equal(isLocalInteractiveTerminal({ NODE_ENV: "development" }), true);
    assert.equal(isLocalInteractiveTerminal({ VERCEL: "1" }), false);
    assert.equal(isLocalInteractiveTerminal({ CI: "true" }), false);
    assert.equal(isLocalInteractiveTerminal({ GITHUB_ACTIONS: "true" }), false);
    assert.equal(isLocalInteractiveTerminal({ NODE_ENV: "production" }), false);
  });

  it("wajib membaca JWT_SECRET dan GOOGLE_DRIVE_MENU_FOLDER_ID dari variabel lingkungan", () => {
    assert.throws(() => getJwtSecretFromEnv({}));
    assert.throws(() => getJwtSecretFromEnv({ JWT_SECRET: "terlalu-pendek" }));
    const key = getJwtSecretFromEnv({ JWT_SECRET: "contoh-kunci-uji-acak-minimal-32-karakter" });
    assert.ok(key.byteLength >= 32);

    assert.throws(() => getDriveRootFolderIdFromEnv({}));
    assert.equal(
      getDriveRootFolderIdFromEnv({ GOOGLE_DRIVE_MENU_FOLDER_ID: "CONTOH_ID_DRIVE_123" }),
      "CONTOH_ID_DRIVE_123"
    );
  });

  it("pemindaian statis: tidak ada kata sandi bawaan, fallback secret, ID Drive asli, atau auto-seed Vercel", () => {
    const checkedFiles = [
      "prisma/seed.ts",
      "src/lib/auth.ts",
      "src/proxy.ts",
      "src/lib/google-cli.ts",
      "src/app/organizations/page.tsx",
      "src/app/drive-sync/page.tsx",
      "src/lib/google-cli.test.ts",
      "README.md",
      "DEPLOY.md",
      ".env.example",
      "vercel.json",
    ];

    for (const rel of checkedFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!/JWT_SECRET\s*\|\|\s*["'][^"']+["']/.test(content), `Fallback JWT_SECRET hardcoded ditemukan di ${rel}`);
      assert.ok(
        !/GOOGLE_DRIVE_MENU_FOLDER_ID\s*\|\|\s*["'][^"']+["']/.test(content),
        `Fallback GOOGLE_DRIVE_MENU_FOLDER_ID hardcoded ditemukan di ${rel}`
      );
      assert.ok(!/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]{10,}/.test(content), `URL folder Drive asli ditemukan di ${rel}`);
      assert.ok(!/08[0-9]{8,}/.test(content), `Nomor telepon pribadi ditemukan di ${rel}`);
    }

    const seedSrc = fs.readFileSync(path.join(ROOT, "prisma/seed.ts"), "utf8");
    assert.ok(!/bcrypt\.hash\(\s*["']/.test(seedSrc), "seed.ts tidak boleh meng-hash kata sandi literal tetap");

    const orgSrc = fs.readFileSync(path.join(ROOT, "src/app/organizations/page.tsx"), "utf8");
    assert.ok(!/password:\s*["'][^"']+["']/.test(orgSrc), "Form pengguna baru tidak boleh memakai kata sandi bawaan tetap");

    const drivePageSrc = fs.readFileSync(path.join(ROOT, "src/app/drive-sync/page.tsx"), "utf8");
    assert.ok(
      !/useState\(\s*["'][A-Za-z0-9_-]{15,}["']\s*\)/.test(drivePageSrc),
      "drive-sync/page.tsx tidak boleh menyimpan ID folder Drive tetap"
    );

    const vercelCfg = fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8");
    assert.ok(!/db:seed|db push/i.test(vercelCfg), "vercel.json tidak boleh menjalankan db push/seed otomatis saat build");

    const envExample = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
    for (const line of envExample.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      assert.ok(trimmed.endsWith("="), `.env.example tidak boleh berisi nilai: ${trimmed}`);
    }
  });
});
