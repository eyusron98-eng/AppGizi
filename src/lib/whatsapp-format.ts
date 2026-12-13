export interface WaPortionInput {
  label: string;
  order?: number;
  energi: number;
  protein: number;
  lemak: number;
  karbohidrat: number;
  serat: number;
}

export interface WaLogSource {
  logDate: string;
  menuTitle?: string | null;
  targetGroup: { name: string };
  snapEnergi: number;
  snapProtein: number;
  snapLemak: number;
  snapKarbo: number;
  snapSerat: number;
}

/**
 * Memformat angka gizi dengan 1 desimal memakai koma Indonesia (mis. 412,9 atau 16,0).
 */
export function formatIdDecimal(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return num.toFixed(1).replace(".", ",");
}

/**
 * Memformat tanggal ISO YYYY-MM-DD menjadi "Jumat, 11 Desember 2026".
 */
export function formatIdFullDate(isoDate: string): string {
  try {
    const clean = isoDate.slice(0, 10);
    const d = new Date(`${clean}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return clean;
    return d.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return isoDate.slice(0, 10);
  }
}

/**
 * Menentukan label porsi ringkas & urutan tampil standar WA:
 * 1. Porsi Besar -> 2. Porsi Kecil -> 3. Porsi Balita
 */
export function resolvePortionLabel(
  targetGroupName: string,
  menuTitle?: string | null
): { label: string; order: number } {
  const tg = (targetGroupName || "").toLowerCase();
  const title = (menuTitle || "").toLowerCase();

  if (
    title.includes("[porsi kecil - balita]") ||
    title.includes("balita") ||
    tg.includes("balita") ||
    tg.includes("b3")
  ) {
    return { label: "Porsi Balita", order: 3 };
  }
  if (
    tg.includes("besar") ||
    tg.includes("smp") ||
    tg.includes("sma") ||
    tg.includes("(pb)") ||
    title.includes("[porsi besar]")
  ) {
    return { label: "Porsi Besar", order: 1 };
  }
  if (
    tg.includes("kecil") ||
    tg.includes("sd") ||
    tg.includes("paud") ||
    tg.includes("tk") ||
    tg.includes("(pk)") ||
    title.includes("[porsi kecil]")
  ) {
    return { label: "Porsi Kecil", order: 2 };
  }
  return { label: targetGroupName || "Porsi Menu", order: 4 };
}

/**
 * Format pesan WhatsApp untuk 1 hari (Porsi Besar, Porsi Kecil, opsional Porsi Balita).
 *
 * Contoh output:
 * Jumat, 11 Desember 2026
 *
 * Porsi Besar
 * • Energi : 412,9 kkal
 * • Protein : 16,0 g
 * • Lemak : 16,8 g
 * • KH : 49,9 g
 * • Serat : 2,3 g
 */
export function formatWaNutritionDay(
  dateIso: string,
  portions: WaPortionInput[]
): string {
  if (portions.length === 0) return "";

  const sorted = [...portions].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const dateHeader = formatIdFullDate(dateIso);

  const blocks = sorted.map((p) =>
    [
      p.label,
      `• Energi : ${formatIdDecimal(p.energi)} kkal`,
      `• Protein : ${formatIdDecimal(p.protein)} g`,
      `• Lemak : ${formatIdDecimal(p.lemak)} g`,
      `• KH : ${formatIdDecimal(p.karbohidrat)} g`,
      `• Serat : ${formatIdDecimal(p.serat)} g`,
    ].join("\n")
  );

  return `${dateHeader}\n\n${blocks.join("\n\n")}`;
}

/**
 * Mengelompokkan daftar log gizi berdasarkan tanggal lalu memformatnya menjadi pesan WA siap kirim.
 * Jika hanya ada 1 tanggal, hasilnya ringkas langsung tanpa pemisah tambahan.
 */
export function formatWaNutritionFromLogs(logs: WaLogSource[]): string {
  if (!logs || logs.length === 0) return "";

  const byDate = new Map<string, WaPortionInput[]>();
  for (const log of logs) {
    const dateKey = log.logDate.slice(0, 10);
    const resolved = resolvePortionLabel(log.targetGroup.name, log.menuTitle);
    const existing = byDate.get(dateKey) || [];
    existing.push({
      label: resolved.label,
      order: resolved.order,
      energi: log.snapEnergi,
      protein: log.snapProtein,
      lemak: log.snapLemak,
      karbohidrat: log.snapKarbo,
      serat: log.snapSerat,
    });
    byDate.set(dateKey, existing);
  }

  const dayTexts: string[] = [];
  for (const [dateKey, portions] of byDate.entries()) {
    dayTexts.push(formatWaNutritionDay(dateKey, portions));
  }

  return dayTexts.join("\n\n──────────\n\n");
}

/**
 * Membuat tautan langsung untuk membuka WhatsApp dengan teks laporan yang sudah terisi.
 */
export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Menyalin teks ke clipboard dengan fallback yang aman untuk Safari iOS/iPadOS & Android.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea di bawah (mis. Safari iOS atau non-HTTPS)
    }
  }

  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
