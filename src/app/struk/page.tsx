"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  Bluetooth,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  Settings2,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import {
  encodeReceiptESCPOS,
  printViaWebBluetooth,
  type StrukPrintPayload,
  type StrukTemplateConfig,
} from "@/lib/struk-escpos";

interface DapurOpt {
  id: string;
  kode: string;
  namaResmi: string;
}
interface PeriodeOpt {
  id: string;
  kode: string;
}
interface PemasokOpt {
  id: string;
  kode: string;
  nama: string;
}
interface PosBiayaOpt {
  id: string;
  kode: string;
  nama: string;
}
interface KatalogItem {
  id: string;
  nama: string;
  kategori: string;
  satuan: string;
  hargaDefault: number;
  posBiaya: { id: string; kode: string; nama: string };
}
interface TemplateRow extends StrukTemplateConfig {
  id: string;
  dapur: { id: string; kode: string; namaResmi: string };
}
interface CartItem {
  key: string;
  nama: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  posBiayaKode: string;
}
interface RiwayatNotaRow {
  id: string;
  noNota: string;
  tglBelanja: string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  dapur: { kode: string; namaResmi: string };
  pemasok: { kode: string; nama: string };
  posBiaya: { kode: string; nama: string };
}

function formatRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

function todayIsoWib(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export default function StrukPage() {
  const [tab, setTab] = useState<"kasir" | "katalog" | "templat">("kasir");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [printStatus, setPrintStatus] = useState("");

  const [canCreate, setCanCreate] = useState(false);
  const [dapurList, setDapurList] = useState<DapurOpt[]>([]);
  const [periodeList, setPeriodeList] = useState<PeriodeOpt[]>([]);
  const [pemasokList, setPemasokList] = useState<PemasokOpt[]>([]);
  const [posBiayaList, setPosBiayaList] = useState<PosBiayaOpt[]>([]);
  const [katalog, setKatalog] = useState<KatalogItem[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [riwayat, setRiwayat] = useState<RiwayatNotaRow[]>([]);

  // Form transaksi kasir
  const [dapurKode, setDapurKode] = useState("");
  const [periodeKode, setPeriodeKode] = useState("");
  const [pemasokKode, setPemasokKode] = useState("");
  const [tglBelanja, setTglBelanja] = useState(todayIsoWib());
  const [cart, setCart] = useState<CartItem[]>([]);
  const [manualItem, setManualItem] = useState({
    nama: "",
    qty: "1",
    satuan: "pcs",
    hargaSatuan: "",
    posBiayaKode: "OP-LAIN",
  });
  const [lastReceipt, setLastReceipt] = useState<StrukPrintPayload | null>(null);

  // Form tambah katalog
  const [katalogForm, setKatalogForm] = useState({
    nama: "",
    kategori: "ATK",
    satuan: "pcs",
    hargaDefault: "",
    posBiayaKode: "OP-ATK",
  });

  // Form templat cetak termal
  const [tmplForm, setTmplForm] = useState<StrukTemplateConfig>({
    ukuranKertas: "58mm",
    namaToko: "",
    alamat: "",
    telepon: "",
    judulDokumen: "STRUK BELANJA OPERASIONAL",
    footer: "Dicatat otomatis ke Buku Nota AppGizi",
    catatan: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/struk", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat data struk");
      setCanCreate(Boolean(data.canCreate));
      setDapurList(data.dapurList || []);
      setPeriodeList(data.periodeList || []);
      setPemasokList(data.pemasokList || []);
      setPosBiayaList(data.posBiayaList || []);
      setKatalog(data.katalog || []);
      setTemplates(data.templates || []);
      setRiwayat(data.riwayatNota || []);

      setDapurKode((prev) => prev || data.dapurList?.[0]?.kode || "");
      setPeriodeKode((prev) => prev || data.periodeList?.[0]?.kode || "");
      setPemasokKode((prev) => prev || data.pemasokList?.[0]?.kode || "");
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal memuat struk" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeDapur = useMemo(
    () => dapurList.find((d) => d.kode === dapurKode) || null,
    [dapurList, dapurKode]
  );

  const activeTemplate: StrukTemplateConfig = useMemo(() => {
    const found = templates.find((t) => t.dapur.kode === dapurKode);
    if (found) {
      return {
        ukuranKertas: found.ukuranKertas === "80mm" ? "80mm" : "58mm",
        namaToko: found.namaToko,
        alamat: found.alamat,
        telepon: found.telepon,
        judulDokumen: found.judulDokumen,
        footer: found.footer,
        catatan: found.catatan,
      };
    }
    return {
      ukuranKertas: "58mm",
      namaToko: activeDapur?.namaResmi || "SPPG MBG",
      alamat: "",
      telepon: "",
      judulDokumen: "STRUK BELANJA OPERASIONAL",
      footer: "Dicatat otomatis ke Buku Nota AppGizi",
      catatan: "",
    };
  }, [templates, dapurKode, activeDapur]);

  useEffect(() => {
    setTmplForm(activeTemplate);
  }, [activeTemplate]);

  const totalCart = useMemo(
    () => cart.reduce((acc, it) => acc + Math.round(it.qty * it.hargaSatuan), 0),
    [cart]
  );

  function addCatalogToCart(k: KatalogItem) {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.nama === k.nama && x.posBiayaKode === k.posBiaya.kode);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      return [
        ...prev,
        {
          key: `${k.id}-${Date.now()}`,
          nama: k.nama,
          qty: 1,
          satuan: k.satuan,
          hargaSatuan: k.hargaDefault,
          posBiayaKode: k.posBiaya.kode,
        },
      ];
    });
  }

  function addManualToCart(e: React.FormEvent) {
    e.preventDefault();
    const qty = Number(manualItem.qty.replace(",", "."));
    const harga = Math.round(Number(manualItem.hargaSatuan));
    if (!manualItem.nama.trim() || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(harga) || harga < 0) {
      return;
    }
    setCart((prev) => [
      ...prev,
      {
        key: `man-${Date.now()}`,
        nama: manualItem.nama.trim(),
        qty,
        satuan: manualItem.satuan.trim() || "pcs",
        hargaSatuan: harga,
        posBiayaKode: manualItem.posBiayaKode,
      },
    ]);
    setManualItem({ nama: "", qty: "1", satuan: "pcs", hargaSatuan: "", posBiayaKode: manualItem.posBiayaKode });
  }

  async function handleCheckout() {
    if (cart.length === 0) return;
    setBusy(true);
    setMsg(null);
    try {
      const idempotencyKey = `struk-${dapurKode}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch("/api/struk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "checkout",
          dapurKode,
          periodeKode,
          pemasokKode,
          tglBelanja,
          jenis: "RUTIN",
          status: "FINAL",
          idempotencyKey,
          items: cart.map((c) => ({
            nama: c.nama,
            qty: c.qty,
            satuan: c.satuan,
            hargaSatuan: c.hargaSatuan,
            posBiayaKode: c.posBiayaKode,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mencatat struk");

      const sup = pemasokList.find((p) => p.kode === pemasokKode);
      setLastReceipt({
        noNota: data.noNotaUtama,
        tanggal: tglBelanja,
        dapurKode,
        dapurNama: activeDapur?.namaResmi || dapurKode,
        pemasokNama: sup ? `${sup.kode} - ${sup.nama}` : pemasokKode,
        items: cart.map((c) => ({
          nama: c.nama,
          qty: c.qty,
          satuan: c.satuan,
          hargaSatuan: c.hargaSatuan,
          total: Math.round(c.qty * c.hargaSatuan),
        })),
        total: data.totalStruk,
      });
      setCart([]);
      setMsg({
        type: "ok",
        text: `Struk berhasil dicatat sebagai ${data.notas.length} baris Nota (${data.noNotaUtama}, total ${formatRp(data.totalStruk)}) dan langsung masuk perhitungan LPDH.`,
      });
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal checkout struk" });
    } finally {
      setBusy(false);
    }
  }

  async function handleBluetoothPrint(payload: StrukPrintPayload) {
    setPrintStatus("");
    try {
      const bytes = encodeReceiptESCPOS(payload, activeTemplate);
      await printViaWebBluetooth(bytes, setPrintStatus);
    } catch (err) {
      setPrintStatus(err instanceof Error ? err.message : "Gagal cetak Bluetooth");
    }
  }

  async function handleAddKatalog(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/struk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_katalog",
          dapurKode: dapurKode || null,
          nama: katalogForm.nama,
          kategori: katalogForm.kategori,
          satuan: katalogForm.satuan,
          hargaDefault: Math.round(Number(katalogForm.hargaDefault) || 0),
          posBiayaKode: katalogForm.posBiayaKode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan katalog");
      setKatalogForm({ nama: "", kategori: "ATK", satuan: "pcs", hargaDefault: "", posBiayaKode: "OP-ATK" });
      setMsg({ type: "ok", text: `Barang "${data.item.nama}" ditambahkan ke katalog operasional.` });
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal tambah katalog" });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/struk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_template",
          dapurKode,
          ...tmplForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan templat");
      setMsg({ type: "ok", text: `Templat cetak termal (${tmplForm.ukuranKertas}) untuk dapur ${dapurKode} tersimpan.` });
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal simpan templat" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Struk Operasional & Cetak Termal"
      subtitle="Pengganti aplikasi struk-operasional • Setiap struk langsung masuk Buku Nota & LPDH tanpa ketik ulang • Cetak Bluetooth ESC/POS 58mm/80mm"
      actions={
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold text-[#14211b] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
        </button>
      }
    >
      {msg && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between ${
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4 print:hidden">
        <button
          type="button"
          onClick={() => setTab("kasir")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
            tab === "kasir" ? "bg-[#0f5132] text-white" : "bg-white border border-[#dfe5de] text-[#14211b]"
          }`}
        >
          <ShoppingCart className="h-3.5 w-3.5" /> Kasir Struk &amp; Cetak
        </button>
        <button
          type="button"
          onClick={() => setTab("katalog")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
            tab === "katalog" ? "bg-[#0f5132] text-white" : "bg-white border border-[#dfe5de] text-[#14211b]"
          }`}
        >
          <PackagePlus className="h-3.5 w-3.5" /> Katalog Operasional ({katalog.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("templat")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
            tab === "templat" ? "bg-[#0f5132] text-white" : "bg-white border border-[#dfe5de] text-[#14211b]"
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" /> Templat Printer ({activeTemplate.ukuranKertas})
        </button>
      </div>

      {/* TAB 1: KASIR STRUK */}
      {tab === "kasir" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4 print:hidden">
            {/* Header Dapur/Periode/Pemasok */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Dapur</label>
                <select
                  value={dapurKode}
                  onChange={(e) => setDapurKode(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
                >
                  {dapurList.map((d) => (
                    <option key={d.id} value={d.kode}>
                      {d.kode} — {d.namaResmi}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Periode</label>
                <select
                  value={periodeKode}
                  onChange={(e) => setPeriodeKode(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
                >
                  {periodeList.map((p) => (
                    <option key={p.id} value={p.kode}>
                      {p.kode}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Pemasok</label>
                <select
                  value={pemasokKode}
                  onChange={(e) => setPemasokKode(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
                >
                  {pemasokList.map((p) => (
                    <option key={p.id} value={p.kode}>
                      {p.kode} — {p.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Tanggal Belanja</label>
                <input
                  type="date"
                  value={tglBelanja}
                  onChange={(e) => setTglBelanja(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs font-num"
                />
              </div>
            </div>

            {/* Tambah Barang Cepat dari Katalog */}
            {katalog.length > 0 && canCreate && (
              <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
                <div className="text-xs font-bold text-[#14211b] mb-2">Klik Barang dari Katalog</div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {katalog.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => addCatalogToCart(k)}
                      className="text-left rounded-xl border border-[#dfe5de] hover:border-emerald-600 hover:bg-emerald-50/50 p-2.5 cursor-pointer"
                    >
                      <div className="text-xs font-bold text-[#14211b] truncate">{k.nama}</div>
                      <div className="text-[10px] text-[#52635b]">
                        {k.kategori} • {k.posBiaya.kode}
                      </div>
                      <div className="text-xs font-semibold text-emerald-900 font-num mt-1">
                        {formatRp(k.hargaDefault)} / {k.satuan}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input Barang Manual ke Keranjang */}
            {canCreate && (
              <form
                onSubmit={addManualToCart}
                className="bg-white rounded-2xl border border-[#dfe5de] p-4 space-y-2.5"
              >
                <div className="text-xs font-bold text-[#14211b]">Tambah Item Operasional ke Keranjang</div>
                <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                  <input
                    required
                    placeholder="Nama barang (mis. Sabun Cuci)"
                    value={manualItem.nama}
                    onChange={(e) => setManualItem({ ...manualItem, nama: e.target.value })}
                    className="col-span-2 rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
                  />
                  <select
                    value={manualItem.posBiayaKode}
                    onChange={(e) => setManualItem({ ...manualItem, posBiayaKode: e.target.value })}
                    className="rounded-xl border border-[#dfe5de] px-2 py-2 text-xs"
                  >
                    {posBiayaList.map((p) => (
                      <option key={p.id} value={p.kode}>
                        {p.kode} — {p.nama}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    type="number"
                    step="any"
                    min="0.1"
                    placeholder="Qty"
                    value={manualItem.qty}
                    onChange={(e) => setManualItem({ ...manualItem, qty: e.target.value })}
                    className="rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs font-num"
                  />
                  <input
                    required
                    placeholder="Satuan"
                    value={manualItem.satuan}
                    onChange={(e) => setManualItem({ ...manualItem, satuan: e.target.value })}
                    className="rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
                  />
                  <input
                    required
                    type="number"
                    min="0"
                    placeholder="Harga Rp"
                    value={manualItem.hargaSatuan}
                    onChange={(e) => setManualItem({ ...manualItem, hargaSatuan: e.target.value })}
                    className="rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs font-num"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Masuk Keranjang
                  </button>
                </div>
              </form>
            )}

            {/* Riwayat Struk Operasional (dari Nota) */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#dfe5de] text-xs font-bold text-[#14211b]">
                Riwayat Nota Operasional Terakhir ({riwayat.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f4f7f4] text-[#52635b]">
                    <tr>
                      <th className="px-3 py-2">No Nota</th>
                      <th className="px-3 py-2">Tanggal &amp; Pos</th>
                      <th className="px-3 py-2">Uraian</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Cetak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1ec]">
                    {riwayat.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-[#52635b]">
                          Belum ada nota operasional.
                        </td>
                      </tr>
                    ) : (
                      riwayat.slice(0, 20).map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-mono font-semibold">{r.noNota}</td>
                          <td className="px-3 py-2 text-[11px] text-[#52635b]">
                            {r.tglBelanja.slice(0, 10)} • {r.posBiaya.kode}
                          </td>
                          <td className="px-3 py-2">
                            {r.uraian} ({r.qty} {r.satuan})
                          </td>
                          <td className="px-3 py-2 text-right font-num font-bold">{formatRp(r.total)}</td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setLastReceipt({
                                  noNota: r.noNota,
                                  tanggal: r.tglBelanja.slice(0, 10),
                                  dapurKode: r.dapur.kode,
                                  dapurNama: r.dapur.namaResmi,
                                  pemasokNama: `${r.pemasok.kode} - ${r.pemasok.nama}`,
                                  items: [
                                    {
                                      nama: r.uraian,
                                      qty: r.qty,
                                      satuan: r.satuan,
                                      hargaSatuan: r.hargaSatuan,
                                      total: r.total,
                                    },
                                  ],
                                  total: r.total,
                                })
                              }
                              className="rounded-lg border border-[#dfe5de] px-2 py-1 text-[11px] font-semibold hover:bg-[#f4f7f4] cursor-pointer"
                            >
                              Pratinjau
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* KOLOM KANAN: KERANJANG & PRATINJAU STRUK TERMAL */}
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 space-y-3 print:hidden">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#14211b]">Keranjang Struk ({cart.length})</h3>
                <span className="text-sm font-bold text-emerald-900 font-num">{formatRp(totalCart)}</span>
              </div>
              {cart.length === 0 ? (
                <p className="text-xs text-[#52635b]">Tambahkan item dari katalog atau form manual.</p>
              ) : (
                <div className="space-y-2">
                  {cart.map((c) => (
                    <div
                      key={c.key}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#edf1ec] p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#14211b] truncate">{c.nama}</div>
                        <div className="text-[11px] text-[#52635b] font-num">
                          {c.qty} {c.satuan} × {formatRp(c.hargaSatuan)} ({c.posBiayaKode})
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold font-num">
                          {formatRp(Math.round(c.qty * c.hargaSatuan))}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCart((p) => p.filter((x) => x.key !== c.key))}
                          className="text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {canCreate && (
                <button
                  type="button"
                  disabled={busy || cart.length === 0}
                  onClick={handleCheckout}
                  className="w-full rounded-xl bg-[#0f5132] py-2.5 text-xs font-bold text-white hover:bg-[#0c4128] disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Mencatat ke Buku Nota..." : "Simpan ke Buku Nota & Buat Struk"}
                </button>
              )}
            </div>

            {/* Pratinjau Struk Termal */}
            {lastReceipt && (
              <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 space-y-3">
                <div className="flex items-center justify-between print:hidden">
                  <span className="text-xs font-bold text-[#14211b]">
                    Pratinjau Struk ({activeTemplate.ukuranKertas})
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleBluetoothPrint(lastReceipt)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      <Bluetooth className="h-3 w-3" /> Bluetooth
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#dfe5de] px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Printer className="h-3 w-3" /> PDF/Print
                    </button>
                  </div>
                </div>
                {printStatus && (
                  <div className="text-[11px] text-blue-800 bg-blue-50 rounded-lg px-2.5 py-1.5 print:hidden">
                    {printStatus}
                  </div>
                )}

                <div
                  className={`mx-auto border border-dashed border-gray-400 p-3 font-mono text-[11px] bg-white text-black ${
                    activeTemplate.ukuranKertas === "80mm" ? "max-w-[300px]" : "max-w-[230px]"
                  }`}
                >
                  <div className="text-center font-bold">{activeTemplate.namaToko}</div>
                  {activeTemplate.alamat && <div className="text-center text-[10px]">{activeTemplate.alamat}</div>}
                  <div className="text-center text-[10px] mt-0.5">{activeTemplate.judulDokumen}</div>
                  <div className="border-t border-dashed border-gray-400 my-1.5" />
                  <div>No: {lastReceipt.noNota}</div>
                  <div>Tgl: {lastReceipt.tanggal}</div>
                  <div>Dapur: {lastReceipt.dapurKode}</div>
                  <div className="border-t border-dashed border-gray-400 my-1.5" />
                  {lastReceipt.items.map((it, i) => (
                    <div key={i} className="mb-1">
                      <div>{it.nama}</div>
                      <div className="flex justify-between">
                        <span>
                          {it.qty} {it.satuan} x {it.hargaSatuan.toLocaleString("id-ID")}
                        </span>
                        <span>{it.total.toLocaleString("id-ID")}</span>
                      </div>
                    </div>
                  ))}
                  <div className="border-t border-dashed border-gray-400 my-1.5" />
                  <div className="flex justify-between font-bold">
                    <span>TOTAL</span>
                    <span>{formatRp(lastReceipt.total)}</span>
                  </div>
                  {activeTemplate.footer && (
                    <div className="text-center text-[10px] mt-2">{activeTemplate.footer}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: KATALOG OPERASIONAL */}
      {tab === "katalog" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {canCreate && (
            <form
              onSubmit={handleAddKatalog}
              className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#14211b]">Tambah Item Katalog Operasional</h3>
              <input
                required
                placeholder="Nama barang (mis. Masker Medis 1 Box)"
                value={katalogForm.nama}
                onChange={(e) => setKatalogForm({ ...katalogForm, nama: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Kategori (ATK, Kebersihan, APD)"
                  value={katalogForm.kategori}
                  onChange={(e) => setKatalogForm({ ...katalogForm, kategori: e.target.value })}
                  className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Satuan (box, pcs, botol)"
                  value={katalogForm.satuan}
                  onChange={(e) => setKatalogForm({ ...katalogForm, satuan: e.target.value })}
                  className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  type="number"
                  min="0"
                  placeholder="Harga default (Rp)"
                  value={katalogForm.hargaDefault}
                  onChange={(e) => setKatalogForm({ ...katalogForm, hargaDefault: e.target.value })}
                  className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
                />
                <select
                  value={katalogForm.posBiayaKode}
                  onChange={(e) => setKatalogForm({ ...katalogForm, posBiayaKode: e.target.value })}
                  className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
                >
                  {posBiayaList.map((p) => (
                    <option key={p.id} value={p.kode}>
                      {p.kode} — {p.nama}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Simpan ke Katalog
              </button>
            </form>
          )}
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-5">
            <h3 className="text-sm font-bold text-[#14211b] mb-3">Daftar Katalog Aktif</h3>
            <div className="space-y-2">
              {katalog.length === 0 ? (
                <p className="text-xs text-[#52635b]">Belum ada item katalog.</p>
              ) : (
                katalog.map((k) => (
                  <div
                    key={k.id}
                    className="flex justify-between items-center rounded-xl border border-[#edf1ec] p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#14211b]">{k.nama}</div>
                      <div className="text-[11px] text-[#52635b]">
                        {k.kategori} • Pos {k.posBiaya.kode}
                      </div>
                    </div>
                    <div className="font-bold font-num text-emerald-900">
                      {formatRp(k.hargaDefault)}/{k.satuan}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TEMPLAT PRINTER */}
      {tab === "templat" && (
        <form
          onSubmit={handleSaveTemplate}
          className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-3 max-w-xl"
        >
          <h3 className="text-sm font-bold text-[#14211b]">
            Pengaturan Templat Struk Termal — Dapur {dapurKode}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Ukuran Kertas</label>
              <select
                value={tmplForm.ukuranKertas}
                onChange={(e) =>
                  setTmplForm({ ...tmplForm, ukuranKertas: e.target.value as "58mm" | "80mm" })
                }
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                <option value="58mm">58mm (32 karakter)</option>
                <option value="80mm">80mm (42 karakter)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Judul Dokumen</label>
              <input
                required
                value={tmplForm.judulDokumen || ""}
                onChange={(e) => setTmplForm({ ...tmplForm, judulDokumen: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Nama Header Dapur / SPPG</label>
            <input
              required
              value={tmplForm.namaToko}
              onChange={(e) => setTmplForm({ ...tmplForm, namaToko: e.target.value })}
              className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Alamat Singkat</label>
            <input
              value={tmplForm.alamat || ""}
              onChange={(e) => setTmplForm({ ...tmplForm, alamat: e.target.value })}
              className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Footer Struk</label>
            <input
              value={tmplForm.footer || ""}
              onChange={(e) => setTmplForm({ ...tmplForm, footer: e.target.value })}
              className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            />
          </div>
          {canCreate && (
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Simpan Templat Printer
            </button>
          )}
        </form>
      )}
    </AppShell>
  );
}
