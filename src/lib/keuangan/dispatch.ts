import type { FinActor, FinParams, FinResult } from "./context";
import { JENIS_KATEGORI } from "./constants";
import {
  addDapur,
  addPeriode,
  addPettyTopup,
  addVATopup,
  closePeriode,
  deleteDapur,
  deletePeriode,
  getActivePeriode,
  getDapur,
  getPeriodeList,
  getPettyTopups,
  getVATopups,
  updateDapur,
  updateIdentitasDapur,
  updatePeriode,
} from "./periode";
import {
  addTransaksi,
  addUser,
  decideTxChange,
  deleteTransaksi,
  deleteUser,
  getDashboard,
  getMyProfile,
  getTransaksi,
  getTxChanges,
  getUsers,
  requestTxChange,
  updateMyProfile,
  updateTransaksi,
  updateUser,
} from "./transaksi";
import {
  addBiayaAdmin,
  batalkanItem,
  createPengajuan,
  decideBackdatePengajuan,
  decidePengajuan,
  getBankVA,
  getPenerima,
  getPengajuan,
  getRealisasiList,
  realisasiItem,
  realisasiMassal,
  savePenerima,
  updatePengajuanItem,
} from "./pengajuan";
import {
  getDataLPDH,
  getHarianLPDH,
  getIdentitasLPDH,
  getPaguOps,
  getRelawanBayar,
  getRelawanTetap,
  getRencanaOps,
  saveHarianLPDH,
  saveIdentitasLPDH,
  saveInsentifLPDH,
  saveRelawanBayar,
  saveRelawanTetap,
  saveRencanaOps,
  saveSaldoLPDH,
  saveTopupLPDH,
  saveTtdInsentif,
} from "./lpdh";
import {
  getBADaftar,
  getBeritaAcara,
  getDataPenerima,
  getKwitansiCetak,
  getKwitansiHarian,
  getKwitansiPerlu,
  getLogoKop,
  getPenandatangan,
  getTtd,
  getTtdPengesahan,
  getTugasHarian,
  hapusDataPenerima,
  hapusTtd,
  saveDataPenerima,
  saveLogoKop,
  saveTtd,
  simpanKwitansiFile,
  terbitkanKwitansi,
  uploadBukti,
} from "./dokumen";

export const READONLY_ACTIONS: ReadonlySet<string> = new Set([
  "ping",
  "getPeriodeList",
  "getActivePeriode",
  "getPettyTopups",
  "getVATopups",
  "getTransaksi",
  "getDashboard",
  "getMyProfile",
  "getUsers",
  "getDapur",
  "getKategori",
  "getPenerima",
  "getPengajuan",
  "getRealisasiList",
  "getTxChanges",
  "getTtd",
  "getKwitansiHarian",
  // getKwitansiCetak sengaja tidak di sini: ia memberi nomor kwitansi relawan yang belum
  // bernomor, jadi menulis data dan hanya boleh lewat POST (review kedua, dispatch.ts:109).
  "getTugasHarian",
  "getBankVA",
  "getKwitansiPerlu",
  "getTtdPengesahan",
  "getDataPenerima",
  "getBeritaAcara",
  "getBADaftar",
  "getIdentitasLPDH",
  "getDataLPDH",
  "getRencanaOps",
  "getPaguOps",
  "getHarianLPDH",
  "getRelawanBayar",
  "getRelawanTetap",
  "getPenandatangan",
  "getLogoKop",
]);

export async function dispatchKeuanganAction(
  me: FinActor,
  action: string,
  params: FinParams
): Promise<FinResult> {
  if (me.readonly && !READONLY_ACTIONS.has(action)) {
    return { ok: false, error: "Akun Auditor bersifat baca-saja (read-only)." };
  }

  switch (action) {
    case "ping":
      return { ok: true, data: { status: "alive", version: "appgizi-pg-v1" } };
    case "getKategori":
      return { ok: true, data: JENIS_KATEGORI };

    // Periode & Topup & Dapur
    case "getPeriodeList":
      return getPeriodeList(me, params);
    case "getActivePeriode":
      return getActivePeriode(me, params);
    case "addPeriode":
      return addPeriode(me, params);
    case "updatePeriode":
      return updatePeriode(me, params);
    case "closePeriode":
      return closePeriode(me, params);
    case "deletePeriode":
      return deletePeriode(me, params);
    case "getPettyTopups":
      return getPettyTopups(me, params);
    case "addPettyTopup":
      return addPettyTopup(me, params);
    case "getVATopups":
      return getVATopups(me, params);
    case "addVATopup":
      return addVATopup(me, params);
    case "getDapur":
      return getDapur();
    case "addDapur":
      return addDapur(me, params);
    case "updateDapur":
      return updateDapur(me, params);
    case "updateIdentitasDapur":
      return updateIdentitasDapur(me, params);
    case "deleteDapur":
      return deleteDapur(me, params);

    // Transaksi, Dashboard, Perubahan, Profile, Users
    case "getTransaksi":
      return getTransaksi(me, params);
    case "addTransaksi":
      return addTransaksi();
    case "updateTransaksi":
      return updateTransaksi(me, params);
    case "deleteTransaksi":
      return deleteTransaksi(me, params);
    case "getDashboard":
      return getDashboard(me, params);
    case "getMyProfile":
      return getMyProfile(me);
    case "updateMyProfile":
      return updateMyProfile(me, params);
    case "getUsers":
      return getUsers(me);
    case "addUser":
      return addUser(me, params);
    case "updateUser":
      return updateUser(me, params);
    case "deleteUser":
      return deleteUser(me, params);
    case "requestTxChange":
      return requestTxChange(me, params);
    case "getTxChanges":
      return getTxChanges(me, params);
    case "decideTxChange":
      return decideTxChange(me, params);

    // Penerima, Pengajuan, Persetujuan, Realisasi, Realisasi Massal
    case "getPenerima":
      return getPenerima();
    case "savePenerima":
      return savePenerima(me, params);
    case "createPengajuan":
      return createPengajuan(me, params);
    case "getPengajuan":
      return getPengajuan(me, params, getBADaftar);
    case "updatePengajuanItem":
      return updatePengajuanItem(me, params);
    case "batalkanItem":
      return batalkanItem(me, params);
    case "decidePengajuan":
      return decidePengajuan(me, params);
    case "decideBackdatePengajuan":
      return decideBackdatePengajuan(me, params);
    case "getRealisasiList":
      return getRealisasiList(me);
    case "realisasiItem":
      return realisasiItem(me, params);
    case "addBiayaAdmin":
      return addBiayaAdmin(me, params);
    case "getBankVA":
      return getBankVA(me, params);
    case "realisasiMassal":
      return realisasiMassal(me, params);

    // LPDH & Rencana Ops
    case "getIdentitasLPDH":
      return getIdentitasLPDH(me, params);
    case "saveIdentitasLPDH":
      return saveIdentitasLPDH(me, params);
    case "getHarianLPDH":
      return getHarianLPDH(me, params);
    case "saveHarianLPDH":
      return saveHarianLPDH(me, params);
    case "getRelawanBayar":
      return getRelawanBayar(me, params);
    case "saveRelawanBayar":
      return saveRelawanBayar(me, params);
    case "getRelawanTetap":
      return getRelawanTetap(me, params);
    case "saveRelawanTetap":
      return saveRelawanTetap(me, params);
    case "saveTopupLPDH":
      return saveTopupLPDH(me, params);
    case "saveInsentifLPDH":
      return saveInsentifLPDH(me, params);
    case "saveTtdInsentif":
      return saveTtdInsentif(me, params);
    case "saveSaldoLPDH":
      return saveSaldoLPDH(me, params);
    case "getDataLPDH":
      return getDataLPDH(me, params);
    case "getRencanaOps":
      return getRencanaOps(me, params);
    case "saveRencanaOps":
      return saveRencanaOps(me, params);
    case "getPaguOps":
      return getPaguOps(me, params);

    // Dokumen, Kwitansi, TTD, Berita Acara, Upload Bukti
    case "uploadBukti":
      return uploadBukti(me, params);
    case "getTtd":
      return getTtd(me, params);
    case "saveTtd":
      return saveTtd(me, params);
    case "hapusTtd":
      return hapusTtd(me, params);
    case "getTtdPengesahan":
      return getTtdPengesahan(me, params);
    case "getLogoKop":
      return getLogoKop();
    case "saveLogoKop":
      return saveLogoKop(me, params);
    case "getDataPenerima":
      return getDataPenerima(me, params);
    case "saveDataPenerima":
      return saveDataPenerima(me, params);
    case "hapusDataPenerima":
      return hapusDataPenerima(me, params);
    case "getKwitansiHarian":
      return getKwitansiHarian(me, params);
    case "terbitkanKwitansi":
      return terbitkanKwitansi(me, params);
    case "simpanKwitansiFile":
      return simpanKwitansiFile(me, params);
    case "getKwitansiCetak":
      return getKwitansiCetak(me, params);
    case "getKwitansiPerlu":
      return getKwitansiPerlu(me, params);
    case "getTugasHarian":
      return getTugasHarian(me, params);
    case "getBeritaAcara":
      return getBeritaAcara(me, params);
    case "getBADaftar":
      return getBADaftar(me, params);
    case "getPenandatangan":
      return getPenandatangan(me, params);

    default:
      return { ok: false, error: `Unknown action: ${action}` };
  }
}
