import ExcelJS from "exceljs";
import type { SessionUser } from "./auth";
import { computeBeritaAcaraVerificationCode } from "./berita-acara";

// ============================================================================
// Generator LPDH 14-Sheet (Format PPK) Langsung dari Tabel Nota per Periode
// (Tahap 4 — Pilihan B; acuan kamus-data.md Aturan Dasar #3 & Bagian 7 & 11)
// ============================================================================

export const PAGU_OPS_PER_PM_PER_HARI = 3000;
export const LPDH_KAPASITAS = { bb: 40, rl: 60 };

export const LPDH_OPS_BARIS_RESMI: { baris: number; label: string; kodeDefault: string }[] = [
  { baris: 7, label: "Insentif penanggung jawab satuan pendidikan", kodeDefault: "SDM-PIC" },
  { baris: 8, label: "Insentif kader posyandu", kodeDefault: "SDM-KAD" },
  { baris: 9, label: "BPJS Ketenagakerjaan", kodeDefault: "SDM-BPJS" },
  { baris: 10, label: "Listrik", kodeDefault: "OP-LIS" },
  { baris: 11, label: "Air PDAM", kodeDefault: "OP-AIR" },
  { baris: 12, label: "Air minum/galon", kodeDefault: "OP-GAL" },
  { baris: 13, label: "Gas", kodeDefault: "OP-GAS" },
  { baris: 14, label: "Sewa kendaraan", kodeDefault: "OP-KND" },
  { baris: 15, label: "BBM", kodeDefault: "OP-BBM" },
  { baris: 16, label: "Pulsa dan internet", kodeDefault: "OP-NET" },
  { baris: 17, label: "ATK", kodeDefault: "OP-ATK" },
  { baris: 18, label: "Alat kebersihan", kodeDefault: "OP-KBR" },
  { baris: 19, label: "APD (masker, sarung tangan, penutup kepala)", kodeDefault: "OP-APD" },
  { baris: 20, label: "Biaya rapat koordinasi", kodeDefault: "OP-RPT" },
  { baris: 21, label: "Lain-lain", kodeDefault: "OP-LAIN" },
];

export interface NotaForLpdh {
  id: string;
  noNota: string;
  tglBelanja: Date | string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  jenis: "RUTIN" | "TAMBAHAN";
  status: "DRAF" | "FINAL" | "KOREKSI";
  isTelat: boolean;
  pemasok: { kode: string; nama: string };
  bahan: { kode: string; kelompok: string } | null;
  posBiaya: {
    kode: string;
    nama: string;
    kelompokPos: string;
    lpdhSheet: string;
    lpdhBaris: number | null;
  };
  buktiCount: number;
}

export interface LpdhComputedReport {
  dapurKode: string;
  dapurNama: string;
  kodeBgn: string | null;
  periodeKode: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  hariLayanan: number;
  totalPmSps: number;
  paguOperasional: number;
  totalBahanBaku: number;
  totalOperasional: number;
  totalRelawan: number;
  totalInsentif: number;
  totalBelanja: number;
  totalBelanjaTambahan: number;
  serapanAnggaranPct: number;
  porsiRelawanPct: number;
  porsiTambahanBbPct: number;
  jumlahNota: number;
  jumlahNotaDraf: number;
  jumlahNotaTelat: number;
  bahanBakuRows: {
    tglBelanja: string;
    noNota: string;
    uraian: string;
    kelompokBahan: string;
    qty: number;
    satuan: string;
    hargaSatuan: number;
    total: number;
    pemasok: string;
    buktiRef: string;
  }[];
  operasionalRows: {
    baris: number;
    label: string;
    jumlahNota: number;
    total: number;
    daftarNoNota: string;
    ringkasanUraian: string;
  }[];
  relawanRows: {
    tglBelanja: string;
    noNota: string;
    uraian: string;
    qty: number;
    hargaSatuan: number;
    total: number;
  }[];
  insentifRows: {
    tglBelanja: string;
    noNota: string;
    uraian: string;
    total: number;
  }[];
  kodeVerifikasi: string;
}

export function canManageLpdh(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  if (!user) return false;
  return user.role === "ADMIN_PUSAT" || user.role === "AKUNTAN_SPPG" || user.role === "KEPALA_SPPG";
}

function isoDateOnly(d: Date | string): string {
  return (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
}

function joinShort(items: string[], maxLen = 220): string {
  const uniq = Array.from(new Set(items.filter(Boolean)));
  let out = "";
  for (let i = 0; i < uniq.length; i++) {
    const cand = out ? `${out}; ${uniq[i]}` : uniq[i];
    if (cand.length > maxLen - 16) {
      return `${out} (+${uniq.length - i} lainnya)`;
    }
    out = cand;
  }
  return out;
}

/**
 * Menghitung seluruh komponen LPDH secara deterministik langsung dari tabel Nota + TitikLayanan (pm_sps).
 */
export function buildLpdhFromNotas(params: {
  dapurKode: string;
  dapurNama: string;
  kodeBgn: string | null;
  periodeKode: string;
  tanggalMulai: Date | string;
  tanggalSelesai: Date | string;
  hariLayanan: number;
  totalPmSps: number;
  notaList: NotaForLpdh[];
}): LpdhComputedReport {
  const sorted = [...params.notaList].sort(
    (a, b) => isoDateOnly(a.tglBelanja).localeCompare(isoDateOnly(b.tglBelanja)) || a.noNota.localeCompare(b.noNota)
  );

  let totalBahanBaku = 0;
  let totalOperasional = 0;
  let totalRelawan = 0;
  let totalInsentif = 0;
  let totalBelanjaTambahan = 0;
  let jumlahNotaDraf = 0;
  let jumlahNotaTelat = 0;

  const bahanBakuRows: LpdhComputedReport["bahanBakuRows"] = [];
  const relawanRows: LpdhComputedReport["relawanRows"] = [];
  const insentifRows: LpdhComputedReport["insentifRows"] = [];
  const opsByRow = new Map<number, NotaForLpdh[]>();

  for (const n of sorted) {
    if (n.status === "DRAF") jumlahNotaDraf++;
    if (n.isTelat) jumlahNotaTelat++;

    const tgl = isoDateOnly(n.tglBelanja);
    const sheet = n.posBiaya.lpdhSheet;

    if (sheet === "B_BahanBaku") {
      totalBahanBaku += n.total;
      if (n.jenis === "TAMBAHAN") totalBelanjaTambahan += n.total;
      bahanBakuRows.push({
        tglBelanja: tgl,
        noNota: n.noNota,
        uraian: n.uraian,
        kelompokBahan: n.bahan ? `${n.bahan.kode} - ${n.bahan.kelompok}` : "Bahan Baku",
        qty: n.qty,
        satuan: n.satuan,
        hargaSatuan: n.hargaSatuan,
        total: n.total,
        pemasok: `${n.pemasok.kode} - ${n.pemasok.nama}`,
        buktiRef: n.buktiCount > 0 ? `Bukti privat (${n.buktiCount} berkas) di AppGizi` : "Belum unggah bukti",
      });
    } else if (sheet === "C1_Relawan") {
      totalRelawan += n.total;
      relawanRows.push({
        tglBelanja: tgl,
        noNota: n.noNota,
        uraian: n.uraian,
        qty: n.qty,
        hargaSatuan: n.hargaSatuan,
        total: n.total,
      });
    } else if (sheet === "D_Insentif") {
      totalInsentif += n.total;
      insentifRows.push({
        tglBelanja: tgl,
        noNota: n.noNota,
        uraian: n.uraian,
        total: n.total,
      });
    } else {
      totalOperasional += n.total;
      const baris = n.posBiaya.lpdhBaris && n.posBiaya.lpdhBaris >= 7 && n.posBiaya.lpdhBaris <= 21
        ? n.posBiaya.lpdhBaris
        : 21;
      const arr = opsByRow.get(baris) || [];
      arr.push(n);
      opsByRow.set(baris, arr);
    }
  }

  const operasionalRows = LPDH_OPS_BARIS_RESMI.map((def) => {
    const items = opsByRow.get(def.baris) || [];
    const total = items.reduce((acc, x) => acc + x.total, 0);
    return {
      baris: def.baris,
      label: def.label,
      jumlahNota: items.length,
      total,
      daftarNoNota: joinShort(items.map((x) => x.noNota)),
      ringkasanUraian: joinShort(items.map((x) => x.uraian)),
    };
  });

  const totalBelanja = totalBahanBaku + totalOperasional + totalRelawan + totalInsentif;
  const paguOperasional = PAGU_OPS_PER_PM_PER_HARI * params.totalPmSps * params.hariLayanan;
  const serapanAnggaranPct =
    paguOperasional > 0 ? Math.round((totalBelanja / paguOperasional) * 10000) / 100 : 0;
  const porsiRelawanPct =
    totalBelanja > 0 ? Math.round((totalRelawan / totalBelanja) * 10000) / 100 : 0;
  const porsiTambahanBbPct =
    totalBahanBaku > 0 ? Math.round((totalBelanjaTambahan / totalBahanBaku) * 10000) / 100 : 0;

  const kodeVerifikasi = computeBeritaAcaraVerificationCode(
    params.dapurKode,
    params.periodeKode,
    sorted
  );

  return {
    dapurKode: params.dapurKode.toUpperCase(),
    dapurNama: params.dapurNama,
    kodeBgn: params.kodeBgn,
    periodeKode: params.periodeKode,
    tanggalMulai: isoDateOnly(params.tanggalMulai),
    tanggalSelesai: isoDateOnly(params.tanggalSelesai),
    hariLayanan: params.hariLayanan,
    totalPmSps: params.totalPmSps,
    paguOperasional,
    totalBahanBaku,
    totalOperasional,
    totalRelawan,
    totalInsentif,
    totalBelanja,
    totalBelanjaTambahan,
    serapanAnggaranPct,
    porsiRelawanPct,
    porsiTambahanBbPct,
    jumlahNota: sorted.length,
    jumlahNotaDraf,
    jumlahNotaTelat,
    bahanBakuRows,
    operasionalRows,
    relawanRows,
    insentifRows,
    kodeVerifikasi,
  };
}

function getFillHex(cell: ExcelJS.Cell): string {
  const fill = cell.fill as { fgColor?: { argb?: string } } | undefined;
  return fill?.fgColor?.argb ? String(fill.fgColor.argb).slice(-6).toUpperCase() : "";
}

function utcDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Mengisi templat resmi PPK `LPDH_SPPG.xlsx` (14 sheet) memakai ExcelJS tanpa merusak rumus bawaan.
 */
export async function generateLpdhWorkbookBuffer(
  templatePath: string,
  report: LpdhComputedReport,
  nomorDokumen: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(templatePath);

  // 1. Bersihkan sel isian contoh (kuning FFF2CC & biru DDEBF7) tanpa menyentuh rumus Excel
  wb.eachSheet((ws) => {
    ws.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        const hex = getFillHex(cell);
        const val = cell.value as { formula?: string; sharedFormula?: string } | null;
        const hasFormula = Boolean(val && typeof val === "object" && (val.formula || val.sharedFormula));
        if ((hex === "FFF2CC" || hex === "DDEBF7") && !hasFormula) {
          cell.value = null;
        }
      });
    });
  });

  const aPm = wb.getWorksheet("A_PM");
  if (aPm) aPm.getCell("C19").value = null;

  // 2. Isi sheet Identitas
  const ident = wb.getWorksheet("Identitas");
  if (ident) {
    ident.getCell("B5").value = nomorDokumen;
    ident.getCell("B6").value = report.kodeBgn || report.dapurKode;
    ident.getCell("B7").value = report.dapurNama;
    ident.getCell("B12").value = "Yayasan Sinergi Insan Cendekia";
    ident.getCell("B15").value = utcDate(report.tanggalSelesai);
    ident.getCell("B18").value = "HPE";
  }

  // 3. Isi sheet B_BahanBaku (baris 6 s.d. 45)
  const bb = wb.getWorksheet("B_BahanBaku");
  if (bb) {
    report.bahanBakuRows.slice(0, LPDH_KAPASITAS.bb).forEach((row, idx) => {
      const r = 6 + idx;
      bb.getCell(`C${r}`).value = utcDate(row.tglBelanja);
      bb.getCell(`D${r}`).value = row.uraian;
      bb.getCell(`E${r}`).value = row.kelompokBahan;
      bb.getCell(`F${r}`).value = row.qty;
      bb.getCell(`G${r}`).value = row.satuan;
      bb.getCell(`H${r}`).value = row.hargaSatuan;
      bb.getCell(`J${r}`).value = row.pemasok;
      bb.getCell(`K${r}`).value = row.noNota;
      bb.getCell(`L${r}`).value = row.buktiRef;
    });
  }

  // 4. Isi sheet C_Operasional (baris tetap 7 s.d. 21 sesuai templat PPK)
  const ops = wb.getWorksheet("C_Operasional");
  if (ops) {
    const tglAkhir = utcDate(report.tanggalSelesai);
    for (const row of report.operasionalRows) {
      if (row.jumlahNota === 0) continue;
      const r = row.baris;
      ops.getCell(`C${r}`).value = tglAkhir;
      ops.getCell(`E${r}`).value = 1;
      ops.getCell(`F${r}`).value = row.jumlahNota === 1 ? "nota" : `${row.jumlahNota} nota`;
      ops.getCell(`G${r}`).value = row.total;
      ops.getCell(`I${r}`).value = row.daftarNoNota;
      ops.getCell(`J${r}`).value = "Bukti privat tersimpan di AppGizi";
      ops.getCell(`M${r}`).value = row.ringkasanUraian;
    }
  }

  // 5. Isi sheet C1_Relawan (baris 6 s.d. 65)
  const rl = wb.getWorksheet("C1_Relawan");
  if (rl) {
    report.relawanRows.slice(0, LPDH_KAPASITAS.rl).forEach((row, idx) => {
      const r = 6 + idx;
      rl.getCell(`C${r}`).value = row.uraian;
      rl.getCell(`D${r}`).value = "Relawan Dapur";
      rl.getCell(`E${r}`).value = utcDate(row.tglBelanja);
      rl.getCell(`F${r}`).value = row.qty;
      rl.getCell(`G${r}`).value = row.hargaSatuan;
      rl.getCell(`I${r}`).value = "Transfer";
      rl.getCell(`J${r}`).value = row.noNota;
      rl.getCell(`K${r}`).value = "Bukti privat tersimpan di AppGizi";
    });
  }

  // 6. Isi sheet D_Insentif (ringkasan insentif fasilitas jika ada)
  const ins = wb.getWorksheet("D_Insentif");
  if (ins && report.insentifRows.length > 0) {
    ins.getCell("C21").value = report.totalInsentif;
    ins.getCell("C22").value = utcDate(report.insentifRows[0].tglBelanja);
    ins.getCell("C23").value = joinShort(report.insentifRows.map((x) => x.noNota));
  }

  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}
