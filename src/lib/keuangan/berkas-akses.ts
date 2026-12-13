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
}): boolean {
  const unggahSendiri = o.asal?.userId === o.userId;
  const rujukan = new Set(o.dapurRujukan);
  if (o.dapurArsipKwitansi !== null) rujukan.add(o.dapurArsipKwitansi);
  let pemilik: string | null = null;
  if (o.asal?.dapurId) pemilik = o.asal.dapurId;
  else if (o.dapurArsipKwitansi !== null) pemilik = o.dapurArsipKwitansi;
  else if (rujukan.size === 1) pemilik = [...rujukan][0];

  if (PERAN_SEMUA_DAPUR.has(o.peran)) return Boolean(o.asal || rujukan.size);
  if (o.peran === "akuntan" || o.peran === "pic") {
    return unggahSendiri || Boolean(o.dapur && pemilik === o.dapur);
  }
  // Arsip kwitansi berisi nominal per orang: aslap hanya membuka unggahannya sendiri.
  if (o.peran === "aslap") return unggahSendiri;
  return false;
}
