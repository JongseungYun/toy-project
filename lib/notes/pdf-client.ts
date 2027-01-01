import { createClient } from "@/lib/supabase/client";
import { isPdfBytes, MAX_PDF_BYTES, PDF_BUCKET } from "./pdf";
import type { PdfContent } from "./types";

export async function openPdf(file: Blob) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const root = new URL(`/pdfjs/${pdf.version}/`, location.origin).href;
  pdf.GlobalWorkerOptions.workerSrc = root + "legacy/build/pdf.worker.min.mjs";
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: root + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: root + "standard_fonts/",
    wasmUrl: root + "wasm/",
    iccUrl: root + "iccs/",
  });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

type ImportResult = { id: string } | { error: "tooLarge" | "invalid" | "locked" | "failed" };

export async function importPdf(file: File, folderId: string | null): Promise<ImportResult> {
  if (file.size > MAX_PDF_BYTES) return { error: "tooLarge" };
  let pages: number;
  try {
    if (!/\.pdf$/i.test(file.name) || !isPdfBytes(new Uint8Array(await file.slice(0, 5).arrayBuffer()))) {
      return { error: "invalid" };
    }
    const doc = await openPdf(file);
    try {
      pages = doc.numPages;
      const first = await doc.getPage(1);
      await first.getOperatorList();
    } finally {
      await doc.loadingTask.destroy();
    }
  } catch (error) {
    return { error: error instanceof Error && error.name === "PasswordException" ? "locked" : "invalid" };
  }

  try {
    const db = createClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return { error: "failed" };
    const id = crypto.randomUUID();
    const path = `${user.id}/${id}.pdf`;
    const bucket = db.storage.from(PDF_BUCKET);
    const { error } = await bucket.upload(path, file.slice(0, file.size, "application/pdf"));
    if (error) return { error: "failed" };
    const content: PdfContent = { path, fileName: file.name, pages, size: file.size };
    const inserted = await db.from("notes").insert({
      id, format: "pdf", owner_id: user.id, folder_id: folderId,
      title: file.name.replace(/\.pdf$/i, ""), preview: file.name, content,
    });
    if (inserted.error) {
      // 응답만 유실된 경우에는 저장된 원본을 지우지 않는다.
      const check = await db.from("notes").select("id").eq("id", id).maybeSingle();
      if (check.data) return { id };
      if (!check.error) await bucket.remove([path]);
      return { error: "failed" };
    }
    return { id };
  } catch {
    return { error: "failed" };
  }
}
