import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assertValidDriveId, parseServiceAccountFromEnv } from "./google-cli";

describe("Google Service Account & Drive Helper", () => {
  it("memvalidasi format ID Google Drive dengan ketat", () => {
    assert.equal(assertValidDriveId("1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG"), "1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG");
    assert.throws(() => assertValidDriveId("../etc/passwd"));
    assert.throws(() => assertValidDriveId("id; rm -rf /"));
  });

  it("membaca kredensial dari pasangan EMAIL + PRIVATE_KEY dengan \\n", () => {
    const creds = parseServiceAccountFromEnv({
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "appgizi@project.iam.gserviceaccount.com",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----",
    });
    assert.ok(creds);
    assert.equal(creds.clientEmail, "appgizi@project.iam.gserviceaccount.com");
    assert.ok(creds.privateKey.includes("\nABC\n"));
  });

  it("membaca kredensial dari GOOGLE_SERVICE_ACCOUNT_JSON (raw JSON & Base64)", () => {
    const raw = JSON.stringify({
      client_email: "bot@sppg.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\nXYZ\n-----END PRIVATE KEY-----",
    });
    const credsRaw = parseServiceAccountFromEnv({ GOOGLE_SERVICE_ACCOUNT_JSON: raw });
    assert.equal(credsRaw?.clientEmail, "bot@sppg.iam.gserviceaccount.com");

    const b64 = Buffer.from(raw, "utf8").toString("base64");
    const credsB64 = parseServiceAccountFromEnv({ GOOGLE_SERVICE_ACCOUNT_JSON: b64 });
    assert.equal(credsB64?.clientEmail, "bot@sppg.iam.gserviceaccount.com");
  });

  it("mengembalikan null jika env Service Account kosong (fallback CLI lokal)", () => {
    assert.equal(parseServiceAccountFromEnv({}), null);
  });
});
