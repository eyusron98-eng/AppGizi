export interface WaPortionInput {
  label: string;
  order?: number;
  menuTitle?: string | null;
  energi: number;
  protein: number;
  lemak: number;
  karbohidrat: number;
  serat: number;
}

export interface WaDayMeta {
  kitchenName?: string | null;
  menuTitle?: string | null;
  menuDescription?: string | null;
  specialNotes?: string | null;
}

export interface WaLogSource {
  logDate: string;
  menuTitle?: string | null;
  menuDescription?: string | null;
  specialNotes?: string | null;
  kitchen?: { name: string } | null;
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
 * Membersihkan prefix varian porsi seperti "[Porsi Besar] ", "[Porsi Kecil - Balita] " dari judul menu.
 */
export function cleanMenuTitle(title?: string | null): string {
  if (!title) return "";
  return title.replace(/^\[[^\]]+\]\s*/g, "").trim();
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
 * Format pesan WhatsApp untuk 1 hari: diawali Menu Tanggal, nama/deskripsi menu,
 * lalu rincian Nilai Gizi per Porsi (Porsi Besar, Porsi Kecil, opsional Porsi Balita) & catatan khusus.
 */
export function formatWaNutritionDay(
  dateIso: string,
  portions: WaPortionInput[],
  meta?: WaDayMeta
): string {
  if (portions.length === 0) return "";

  const sorted = [...portions].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const dateHeader = formatIdFullDate(dateIso);

  const mainMenuTitle =
    cleanMenuTitle(meta?.menuTitle) ||
    cleanMenuTitle(sorted.find((p) => cleanMenuTitle(p.menuTitle))?.menuTitle);
  const cleanKitchen = meta?.kitchenName?.trim() || "";
  const cleanDesc = meta?.menuDescription?.trim() || "";
  const cleanNotes = meta?.specialNotes?.trim() || "";

  const headerLines: string[] = [`🍽️ *Menu Tanggal ${dateHeader}*`];
  if (cleanKitchen) {
    headerLines.push(`*Dapur :* ${cleanKitchen}`);
  }
  if (mainMenuTitle) {
    headerLines.push(`*Menu :* ${mainMenuTitle}`);
  }
  if (cleanDesc && cleanDesc.toLowerCase() !== mainMenuTitle.toLowerCase()) {
    headerLines.push(`_${cleanDesc}_`);
  }

  const blocks = sorted.map((p) => {
    const portionMenu = cleanMenuTitle(p.menuTitle);
    const lines = [`*${p.label}*`];
    if (
      portionMenu &&
      mainMenuTitle &&
      portionMenu.toLowerCase() !== mainMenuTitle.toLowerCase()
    ) {
      lines.push(`_Menu : ${portionMenu}_`);
    }
    lines.push(
      `• Energi : ${formatIdDecimal(p.energi)} kkal`,
      `• Protein : ${formatIdDecimal(p.protein)} g`,
      `• Lemak : ${formatIdDecimal(p.lemak)} g`,
      `• KH : ${formatIdDecimal(p.karbohidrat)} g`,
      `• Serat : ${formatIdDecimal(p.serat)} g`
    );
    return lines.join("\n");
  });

  const sections: string[] = [
    headerLines.join("\n"),
    `📊 *Nilai Gizi per Porsi :*\n\n${blocks.join("\n\n")}`,
  ];

  if (cleanNotes) {
    sections.push(`📝 *Catatan :* ${cleanNotes}`);
  }

  return sections.join("\n\n");
}

/**
 * Mengelompokkan daftar log gizi berdasarkan tanggal (dan dapur) lalu memformatnya
 * menjadi pesan WA siap kirim dengan header Menu Tanggal, nama menu, dan Nilai Gizi per porsi.
 */
export function formatWaNutritionFromLogs(logs: WaLogSource[]): string {
  if (!logs || logs.length === 0) return "";

  interface DayBucket {
    dateKey: string;
    kitchenName: string;
    menuTitle: string;
    menuDescription: string;
    specialNotesSet: Set<string>;
    portions: WaPortionInput[];
  }

  const buckets = new Map<string, DayBucket>();
  for (const log of logs) {
    const dateKey = log.logDate.slice(0, 10);
    const kitchenName = log.kitchen?.name?.trim() || "";
    const bucketKey = `${dateKey}__${kitchenName}`;
    const resolved = resolvePortionLabel(log.targetGroup.name, log.menuTitle);
    const cleanedTitle = cleanMenuTitle(log.menuTitle);

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        dateKey,
        kitchenName,
        menuTitle: cleanedTitle,
        menuDescription: log.menuDescription?.trim() || "",
        specialNotesSet: new Set<string>(),
        portions: [],
      };
      buckets.set(bucketKey, bucket);
    } else {
      if (!bucket.menuTitle && cleanedTitle) bucket.menuTitle = cleanedTitle;
      if (!bucket.menuDescription && log.menuDescription?.trim()) {
        bucket.menuDescription = log.menuDescription.trim();
      }
    }

    if (log.specialNotes?.trim()) {
      bucket.specialNotesSet.add(log.specialNotes.trim());
    }

    bucket.portions.push({
      label: resolved.label,
      order: resolved.order,
      menuTitle: cleanedTitle,
      energi: log.snapEnergi,
      protein: log.snapProtein,
      lemak: log.snapLemak,
      karbohidrat: log.snapKarbo,
      serat: log.snapSerat,
    });
  }

  const dayTexts: string[] = [];
  for (const bucket of buckets.values()) {
    dayTexts.push(
      formatWaNutritionDay(bucket.dateKey, bucket.portions, {
        kitchenName: bucket.kitchenName,
        menuTitle: bucket.menuTitle,
        menuDescription: bucket.menuDescription,
        specialNotes: Array.from(bucket.specialNotesSet).join(" | "),
      })
    );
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
