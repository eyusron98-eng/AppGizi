// ============================================================================
// Ringkasan Mingguan per Dapur (Tahap 6 — acuan kamus-data.md Bagian 11)
// Dihitung 100% dari data Nota, TitikLayanan, KitchenDailyLog, dan LpdhPeriode
// tanpa isian tambahan.
// ============================================================================

export const PAGU_PER_PM_PER_HARI = 3000;
export const BATAS_SERAPAN_PCT = 100;
export const BATAS_PORSI_RELAWAN_PCT = 55;

export interface RingkasanInputDapur {
  dapurKode: string;
  dapurNama: string;
  statusDapur: string;
  pmSps: number;
  /** Daftar total PM diantar harian (dari KitchenDailyLog.portionsActual dikelompokkan per tanggal) */
  pmDiantarPerHari: number[];
  hariLayanan: number;
  totalBelanja: number;
  totalBahanBaku: number;
  totalRelawan: number;
  totalBelanjaTambahan: number;
  /** Rasio belanja tambahan / total BB (%) pada periode sebelumnya untuk deteksi tren naik */
  porsiTambahanPeriodeLaluPct: number | null;
  jumlahNota: number;
  jumlahNotaTelat: number;
  statusLpdh: "BELUM" | "DRAF" | "FINAL";
  /** Tanggal akhir periode & tanggal evaluasi (WIB) untuk cek tanda bahaya status LPDH */
  tanggalSelesaiPeriode: string; // YYYY-MM-DD
  tanggalEvaluasi: string; // YYYY-MM-DD
}

export interface RingkasanIndikatorDapur {
  dapurKode: string;
  dapurNama: string;
  statusDapur: string;
  pmSps: number;
  pmDiantarMaks: number;
  pmDiantarRata: number;
  selisihPmDiAtasSps: number;
  bahayaPmDiAtasSps: boolean;

  hariLayanan: number;
  paguAnggaran: number;
  totalBelanja: number;
  serapanAnggaranPct: number;
  bahayaSerapanAnggaran: boolean;

  totalRelawan: number;
  porsiRelawanPct: number;
  bahayaPorsiRelawan: boolean;

  totalBahanBaku: number;
  totalBelanjaTambahan: number;
  porsiTambahanPct: number;
  porsiTambahanPeriodeLaluPct: number | null;
  bahayaBelanjaTambahanNaik: boolean;

  jumlahNota: number;
  jumlahNotaTelat: number;
  bahayaNotaTelat: boolean;

  statusLpdh: "BELUM" | "DRAF" | "FINAL";
  bahayaStatusLpdh: boolean;

  jumlahTandaBahaya: number;
  daftarTandaBahaya: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Menghitung seluruh 6 indikator mingguan per dapur beserta tanda bahaya sesuai kamus-data.md Bagian 11.
 */
export function computeRingkasanDapur(input: RingkasanInputDapur): RingkasanIndikatorDapur {
  const pmDays = input.pmDiantarPerHari.filter((v) => Number.isFinite(v) && v > 0);
  const pmDiantarMaks = pmDays.length ? Math.max(...pmDays) : 0;
  const pmDiantarRata = pmDays.length
    ? Math.round(pmDays.reduce((a, b) => a + b, 0) / pmDays.length)
    : 0;

  // 1. PM di atas SPS: pm_diantar - pm_sps > 0
  const selisihPmDiAtasSps = pmDiantarMaks > 0 ? pmDiantarMaks - input.pmSps : 0;
  const bahayaPmDiAtasSps = selisihPmDiAtasSps > 0;

  // 2. Serapan anggaran: total belanja / (3000 x pm_sps x hari layanan) > 100%
  const paguAnggaran = PAGU_PER_PM_PER_HARI * input.pmSps * input.hariLayanan;
  const serapanAnggaranPct =
    paguAnggaran > 0 ? round2((input.totalBelanja / paguAnggaran) * 100) : 0;
  const bahayaSerapanAnggaran = serapanAnggaranPct > BATAS_SERAPAN_PCT;

  // 3. Porsi insentif relawan: SDM-REL / total belanja > 55%
  const porsiRelawanPct =
    input.totalBelanja > 0 ? round2((input.totalRelawan / input.totalBelanja) * 100) : 0;
  const bahayaPorsiRelawan = porsiRelawanPct > BATAS_PORSI_RELAWAN_PCT;

  // 4. Belanja tambahan: nilai jenis TAMBAHAN / total BB (tanda bahaya bila naik antar-periode)
  const porsiTambahanPct =
    input.totalBahanBaku > 0 ? round2((input.totalBelanjaTambahan / input.totalBahanBaku) * 100) : 0;
  const bahayaBelanjaTambahanNaik =
    input.porsiTambahanPeriodeLaluPct !== null &&
    porsiTambahanPct > 0 &&
    porsiTambahanPct > input.porsiTambahanPeriodeLaluPct;

  // 5. Nota telat: jumlah nota (tgl_input - tgl_belanja > 2 hari) > 0
  const bahayaNotaTelat = input.jumlahNotaTelat > 0;

  // 6. Status LPDH: tanda bahaya bila BELUM (atau belum FINAL) pada hari terakhir periode atau sesudahnya
  const sudahHariTerakhirAtauLewat = input.tanggalEvaluasi >= input.tanggalSelesaiPeriode;
  const bahayaStatusLpdh = sudahHariTerakhirAtauLewat && input.statusLpdh !== "FINAL";

  const daftarTandaBahaya: string[] = [];
  if (bahayaPmDiAtasSps) {
    daftarTandaBahaya.push(`PM diantar (+${selisihPmDiAtasSps}) melebihi PM SPS (${input.pmSps})`);
  }
  if (bahayaSerapanAnggaran) {
    daftarTandaBahaya.push(`Serapan anggaran ${serapanAnggaranPct}% (> 100%)`);
  }
  if (bahayaPorsiRelawan) {
    daftarTandaBahaya.push(`Porsi insentif relawan ${porsiRelawanPct}% (> 55%)`);
  }
  if (bahayaBelanjaTambahanNaik) {
    daftarTandaBahaya.push(
      `Belanja tambahan naik (${input.porsiTambahanPeriodeLaluPct}% → ${porsiTambahanPct}% dari BB)`
    );
  }
  if (bahayaNotaTelat) {
    daftarTandaBahaya.push(`${input.jumlahNotaTelat} nota telat input (> 2 hari)`);
  }
  if (bahayaStatusLpdh) {
    daftarTandaBahaya.push(`Status LPDH masih ${input.statusLpdh} pada/lewat hari terakhir periode`);
  }

  return {
    dapurKode: input.dapurKode,
    dapurNama: input.dapurNama,
    statusDapur: input.statusDapur,
    pmSps: input.pmSps,
    pmDiantarMaks,
    pmDiantarRata,
    selisihPmDiAtasSps,
    bahayaPmDiAtasSps,
    hariLayanan: input.hariLayanan,
    paguAnggaran,
    totalBelanja: input.totalBelanja,
    serapanAnggaranPct,
    bahayaSerapanAnggaran,
    totalRelawan: input.totalRelawan,
    porsiRelawanPct,
    bahayaPorsiRelawan,
    totalBahanBaku: input.totalBahanBaku,
    totalBelanjaTambahan: input.totalBelanjaTambahan,
    porsiTambahanPct,
    porsiTambahanPeriodeLaluPct: input.porsiTambahanPeriodeLaluPct,
    bahayaBelanjaTambahanNaik,
    jumlahNota: input.jumlahNota,
    jumlahNotaTelat: input.jumlahNotaTelat,
    bahayaNotaTelat,
    statusLpdh: input.statusLpdh,
    bahayaStatusLpdh,
    jumlahTandaBahaya: daftarTandaBahaya.length,
    daftarTandaBahaya,
  };
}

function fmtRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

/**
 * Menghasilkan teks laporan ringkasan mingguan siap kirim WhatsApp (dan URL wa.me).
 */
export function formatRingkasanWhatsApp(params: {
  periodeKode: string;
  rentangLabel: string;
  items: RingkasanIndikatorDapur[];
}): { text: string; waUrl: string } {
  const lines: string[] = [
    `*RINGKASAN MINGGUAN DAPUR MBG — YAYASAN SINERGI INSAN CENDEKIA*`,
    `Periode: *${params.periodeKode}* (${params.rentangLabel})`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];

  for (const d of params.items) {
    const statusIcon = d.jumlahTandaBahaya > 0 ? "🔴" : "🟢";
    lines.push(``);
    lines.push(`${statusIcon} *${d.dapurKode} — ${d.dapurNama}*`);
    lines.push(
      `• PM Diantar vs SPS: ${d.pmDiantarMaks.toLocaleString("id-ID")} / ${d.pmSps.toLocaleString("id-ID")} (selisih ${d.selisihPmDiAtasSps >= 0 ? "+" : ""}${d.selisihPmDiAtasSps})${d.bahayaPmDiAtasSps ? " ⚠️" : ""}`
    );
    lines.push(
      `• Serapan Anggaran: ${d.serapanAnggaranPct}% (${fmtRp(d.totalBelanja)} / ${fmtRp(d.paguAnggaran)})${d.bahayaSerapanAnggaran ? " ⚠️" : ""}`
    );
    lines.push(
      `• Porsi Relawan: ${d.porsiRelawanPct}% (${fmtRp(d.totalRelawan)})${d.bahayaPorsiRelawan ? " ⚠️" : ""}`
    );
    lines.push(
      `• Belanja Tambahan/BB: ${d.porsiTambahanPct}% (${fmtRp(d.totalBelanjaTambahan)})${d.bahayaBelanjaTambahanNaik ? " ⚠️ NAIK" : ""}`
    );
    lines.push(
      `• Nota Telat (>2 hr): ${d.jumlahNotaTelat} dari ${d.jumlahNota} nota${d.bahayaNotaTelat ? " ⚠️" : ""}`
    );
    lines.push(`• Status LPDH: *${d.statusLpdh}*${d.bahayaStatusLpdh ? " ⚠️" : ""}`);
    if (d.daftarTandaBahaya.length > 0) {
      lines.push(`_Perhatian:_ ${d.daftarTandaBahaya.join("; ")}`);
    }
  }

  lines.push(``);
  lines.push(`_Dihasilkan otomatis dari Buku Nota & Data Dapur AppGizi._`);
  const text = lines.join("\n");
  return {
    text,
    waUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
  };
}
