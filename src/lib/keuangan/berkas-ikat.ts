import type { Prisma } from "@prisma/client";
import type { FinActor } from "./context";
import { driveFileIdDari } from "./drive";

/**
 * Ikat berkas tanpa dapur pemilik (diunggah peran lintas dapur) ke dapur catatan tempat
 * berkas itu ditempel. Hanya pengunggahnya sendiri yang bisa mengikat, supaya akun dapur
 * lain tidak bisa "mengklaim" unggahan admin dengan menempel URL-nya di transaksinya
 * (review keenam, dokumen.ts:64). Berkas yang sudah punya dapur tidak dipindahkan.
 */
export async function ikatBerkasUnggahanSendiri(
  db: Prisma.TransactionClient,
  me: FinActor,
  url: unknown,
  dapurId: string,
): Promise<void> {
  const fileId = driveFileIdDari(url);
  if (!fileId || !dapurId) return;
  await db.finBerkas.updateMany({
    where: { fileId, dapurId: "", userId: me.id },
    data: { dapurId },
  });
}
