export const ROLE_LABELS: Record<string, string> = {
  ADMIN_PUSAT: "Admin Pusat",
  PIC_DAPUR: "PIC Dapur",
  AHLI_GIZI: "Ahli Gizi SPPG",
  OPERATOR_DAPUR: "Operator Dapur",
  AUDITOR: "Auditor / Viewer",
  YAYASAN: "Yayasan",
  AKUNTAN: "Akuntan SPPG",
  ASLAP: "Asisten Lapangan (Aslap)",
  ASISTEN_ADMIN: "Asisten Admin",
};

export const FOOD_SOURCE_LABELS: Record<string, string> = {
  TKPI: "TKPI Kemenkes",
  DKBM: "DKBM",
  CUSTOM_ING: "Custom / ING Kemasan",
  FATSECRET: "FatSecret",
};

export const FOOD_CATEGORY_LABELS: Record<string, string> = {
  SEREALIA: "Serealia & Olahan",
  UMBI: "Umbi-umbian",
  KACANG: "Kacang, Biji & Olahan",
  SAYUR: "Sayuran",
  BUAH: "Buah-buahan",
  HEWANI_DAGING: "Daging & Unggas",
  HEWANI_IKAN: "Ikan & Hasil Laut",
  HEWANI_TELUR: "Telur",
  SUSU: "Susu & Olahan",
  MINYAK_LEMAK: "Minyak & Lemak",
  GULA_BUMBU: "Gula & Bumbu",
  KEMASAN_ING: "Produk Kemasan (ING)",
  LAINNYA: "Lainnya",
};

export const COMPONENT_TYPE_LABELS: Record<string, string> = {
  MAKANAN_POKOK: "Makanan Pokok",
  LAUK_HEWANI: "Lauk Hewani",
  LAUK_NABATI: "Lauk Nabati",
  SAYUR: "Sayur",
  BUAH: "Buah",
  SUSU_MINUMAN: "Susu / Minuman",
  MENU_LENGKAP: "Menu Lengkap",
};

export const COOKING_METHOD_LABELS: Record<string, string> = {
  KUKUS_REBUS: "Kukus / Rebus",
  TUMIS: "Tumis",
  GORENG: "Goreng",
  PANGGANG: "Panggang / Bakar",
  SEGAR: "Segar / Tanpa Masak",
  LAINNYA: "Lainnya",
};

export const DEFAULT_OIL_ABSORPTION: Record<string, number> = {
  KUKUS_REBUS: 0,
  SEGAR: 0,
  PANGGANG: 2,
  TUMIS: 5,
  GORENG: 12,
  LAINNYA: 0,
};

export const WEIGHT_MODE_LABELS: Record<string, string> = {
  BERAT_KOTOR: "Berat Kotor (Mentah + BDD)",
  BERAT_BERSIH: "Berat Bersih (Mentah)",
  BERAT_MATANG: "Berat Matang (Konversi Fk)",
  URT: "Satuan URT",
};

export const MEAL_TIME_LABELS: Record<string, string> = {
  MAKAN_PAGI: "Makan Pagi (20–25% AKG)",
  MAKAN_SIANG: "Makan Siang (30–35% AKG)",
  SELINGAN: "Selingan / PMT (10–15% AKG)",
};

export const MEAL_TIME_SHORT_LABELS: Record<string, string> = {
  MAKAN_PAGI: "Makan Pagi",
  MAKAN_SIANG: "Makan Siang",
  SELINGAN: "Selingan",
};

export const LOG_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Menunggu Verifikasi",
  VERIFIED: "Terverifikasi",
  REJECTED: "Perlu Revisi",
};

export const COMPLIANCE_LABELS: Record<string, string> = {
  MEMENUHI: "Memenuhi Standar",
  MENDEKATI: "Mendekati Target",
  KURANG: "Kurang (Defisit)",
  BERLEBIH: "Berlebih",
};
