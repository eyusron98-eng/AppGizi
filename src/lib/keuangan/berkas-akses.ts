/**
 * Keputusan hak buka berkas keuangan (rute /api/keuangan/berkas/[id]).
 *
 * URL bukti di transaksi, top-up, nota, dan insentif bisa diisi pengguna, jadi tidak
 * membuktikan pemilik berkas. Pemilik ditentukan dari catatan asal unggah (FinBerkas)
 * atau arsip kwitansi buatan server. Berkas lama tanpa catatan asal hanya dibuka bila
 * semua rujukannya menunjuk dapur yang sama (review keempat, berkas/[id]/route.ts:35).
 */
export const PERAN_SEMUA_DAPUR = new Set(["admin", "yayasan", "asisten"]);

export function bolehBukaBerkas(o: {
  peran: string;
  userId: string;
  dapur: string | null | undefined;
  asal: { userId: string; dapurId: string } | null;
  dapurArsipKwitansi: string | null;
  dapurRujukan: string[];
  /** false bila daftar rujukan terpotong batas pencarian, sehingga tidak membuktikan satu dapur. */
  rujukanLengkap?: boolean;
}): boolean {
  const unggahSendiri = o.asal?.userId === o.userId;
  const rujukan = new Set(o.dapurRujukan);
  if (o.dapurArsipKwitansi !== null) rujukan.add(o.dapurArsipKwitansi);
  let pemilik: string | null = null;
  // Berkas yang punya catatan asal hanya mengikuti catatan itu. Catatan tanpa dapur (unggahan
  // peran lintas dapur yang belum diikat) tidak boleh "dimiliki" lewat rujukan, karena URL-nya
  // bisa ditempel di transaksi dapur mana pun (review keenam, dokumen.ts:64). Penarikan dari
  // rujukan hanya untuk berkas lama tanpa catatan asal.
  if (o.asal) pemilik = o.asal.dapurId || null;
  else if (o.dapurArsipKwitansi !== null) pemilik = o.dapurArsipKwitansi;
  else if (rujukan.size === 1 && o.rujukanLengkap !== false) pemilik = [...rujukan][0];

  if (PERAN_SEMUA_DAPUR.has(o.peran)) return Boolean(o.asal || rujukan.size);
  if (o.peran === "akuntan" || o.peran === "pic") {
    return unggahSendiri || Boolean(o.dapur && pemilik === o.dapur);
  }
  // Arsip kwitansi berisi nominal per orang: aslap hanya membuka unggahannya sendiri.
  if (o.peran === "aslap") return unggahSendiri;
  return false;
}

/**
 * Rangkum semua rujukan persis ke sebuah berkas Drive dari hasil pencarian "contains".
 * Semua kecocokan dihitung (bukan hanya yang pertama per tabel), dan bila hasil sebuah
 * tabel mencapai batas, daftar dianggap tidak lengkap (review kelima, route.ts:29).
 */
export function rangkumRujukanBerkas(o: {
  id: string;
  batas: number;
  idDari: (url: string) => string;
  sumber: { dapurId: string; url: string }[][];
  arsip: { dapurId: string; fileId: string; url: string }[];
}): { dapurRujukan: string[]; dapurArsipKwitansi: string | null; lengkap: boolean } {
  let lengkap = true;
  const dapurRujukan: string[] = [];
  for (const rows of o.sumber) {
    if (rows.length >= o.batas) lengkap = false;
    for (const r of rows) if (o.idDari(r.url) === o.id) dapurRujukan.push(r.dapurId);
  }
  if (o.arsip.length >= o.batas) lengkap = false;
  const dapurArsip = new Set(
    o.arsip.filter((r) => r.fileId === o.id || o.idDari(r.url) === o.id).map((r) => r.dapurId),
  );
  // Arsip kwitansi buatan server dianggap pemilik hanya bila semua arsipnya satu dapur.
  if (dapurArsip.size > 1) dapurRujukan.push(...dapurArsip);
  return {
    dapurRujukan,
    dapurArsipKwitansi: dapurArsip.size === 1 ? [...dapurArsip][0] : null,
    lengkap,
  };
}
