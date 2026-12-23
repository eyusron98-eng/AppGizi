// ============================================================================
// Encoder Struk Termal ESC/POS (58mm / 80mm) & Web Bluetooth (Tahap 4 — Pilihan B)
// Menggantikan fitur cetak termal dari repo struk-operasional langsung di AppGizi.
// ============================================================================

export interface StrukPrintItem {
  nama: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
}

export interface StrukPrintPayload {
  noNota: string;
  tanggal: string; // YYYY-MM-DD
  dapurKode: string;
  dapurNama: string;
  pemasokNama: string;
  items: StrukPrintItem[];
  total: number;
}

export interface StrukTemplateConfig {
  ukuranKertas: "58mm" | "80mm";
  namaToko: string;
  alamat?: string;
  telepon?: string;
  judulDokumen?: string;
  footer?: string;
  catatan?: string;
}

function formatAngkaId(n: number): string {
  return Math.round(n).toLocaleString("id-ID");
}

function padLeftRight(left: string, right: string, width: number): string {
  const l = left.slice(0, Math.max(0, width - right.length - 1));
  const spaces = Math.max(1, width - l.length - right.length);
  return `${l}${" ".repeat(spaces)}${right}`;
}

function toAsciiBytes(text: string): number[] {
  const clean = text
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E\n]/g, " ");
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    out.push(clean.charCodeAt(i) & 0x7f);
  }
  return out;
}

/**
 * Menghasilkan byte stream ESC/POS standar untuk printer termal Bluetooth 58mm (32 kol) / 80mm (42 kol).
 */
export function encodeReceiptESCPOS(
  payload: StrukPrintPayload,
  template: StrukTemplateConfig
): Uint8Array {
  const width = template.ukuranKertas === "80mm" ? 42 : 32;
  const line = "-".repeat(width);
  const dblLine = "=".repeat(width);
  const bytes: number[] = [];

  const pushCmd = (...cmd: number[]) => bytes.push(...cmd);
  const pushLine = (txt = "") => bytes.push(...toAsciiBytes(`${txt}\n`));

  // ESC @ (Init printer)
  pushCmd(0x1b, 0x40);
  // Center align
  pushCmd(0x1b, 0x61, 0x01);
  // Bold ON
  pushCmd(0x1b, 0x45, 0x01);
  pushLine(template.namaToko || payload.dapurNama);
  pushCmd(0x1b, 0x45, 0x00);

  if (template.alamat) pushLine(template.alamat);
  if (template.telepon) pushLine(`Telp: ${template.telepon}`);
  pushLine(template.judulDokumen || "STRUK BELANJA OPERASIONAL");
  pushLine(dblLine);

  // Left align
  pushCmd(0x1b, 0x61, 0x00);
  pushLine(`No     : ${payload.noNota}`);
  pushLine(`Tanggal: ${payload.tanggal}`);
  pushLine(`Dapur  : ${payload.dapurKode}`);
  pushLine(`Pemasok: ${payload.pemasokNama}`);
  pushLine(line);

  for (const it of payload.items) {
    pushLine(it.nama.slice(0, width));
    const kiri = `  ${it.qty} ${it.satuan} x ${formatAngkaId(it.hargaSatuan)}`;
    const kanan = formatAngkaId(it.total);
    pushLine(padLeftRight(kiri, kanan, width));
  }

  pushLine(line);
  pushCmd(0x1b, 0x45, 0x01);
  pushLine(padLeftRight("TOTAL", `Rp ${formatAngkaId(payload.total)}`, width));
  pushCmd(0x1b, 0x45, 0x00);
  pushLine(dblLine);

  // Center footer
  pushCmd(0x1b, 0x61, 0x01);
  if (template.catatan) pushLine(template.catatan);
  if (template.footer) pushLine(template.footer);
  pushLine("");
  pushLine("");
  pushLine("");

  // Cut paper (GS V 66 0 — diabaikan aman oleh printer tanpa auto-cutter)
  pushCmd(0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(bytes);
}

/**
 * Mengirim byte ESC/POS ke printer termal melalui Web Bluetooth API (Chrome/Edge Android & Desktop).
 */
export async function printViaWebBluetooth(
  bytes: Uint8Array,
  onStatus?: (msg: string) => void
): Promise<void> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: Record<string, unknown>) => Promise<{
        gatt?: {
          connect: () => Promise<{
            getPrimaryServices: () => Promise<
              {
                getCharacteristics: () => Promise<
                  {
                    properties: { write?: boolean; writeWithoutResponse?: boolean };
                    writeValue?: (v: BufferSource) => Promise<void>;
                    writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
                  }[]
                >;
              }[]
            >;
            disconnect: () => void;
          }>;
        };
      }>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error(
      "Browser ini belum mendukung Web Bluetooth. Gunakan Chrome/Edge di Android/Desktop atau gunakan tombol Cetak/Simpan PDF."
    );
  }

  onStatus?.("Memilih printer Bluetooth...");
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      "000018f0-0000-1000-8000-00805f9b34fb",
      "49535343-fe7d-4ae5-8fa9-9fafd205e455",
      "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
    ],
  });

  if (!device.gatt) throw new Error("Perangkat Bluetooth tidak mendukung GATT.");
  onStatus?.("Menghubungkan ke printer...");
  const server = await device.gatt.connect();
  try {
    const services = await server.getPrimaryServices();
    let writableChar: {
      properties: { write?: boolean; writeWithoutResponse?: boolean };
      writeValue?: (v: BufferSource) => Promise<void>;
      writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
    } | null = null;

    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties.writeWithoutResponse || ch.properties.write) {
          writableChar = ch;
          break;
        }
      }
      if (writableChar) break;
    }

    if (!writableChar) {
      throw new Error("Karakteristik tulis printer termal tidak ditemukan.");
    }

    onStatus?.("Mengirim data struk...");
    const CHUNK = 100;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const slice = bytes.slice(i, i + CHUNK);
      if (writableChar.properties.writeWithoutResponse && writableChar.writeValueWithoutResponse) {
        await writableChar.writeValueWithoutResponse(slice);
      } else if (writableChar.writeValue) {
        await writableChar.writeValue(slice);
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    onStatus?.("Struk berhasil dicetak!");
  } finally {
    server.disconnect();
  }
}
