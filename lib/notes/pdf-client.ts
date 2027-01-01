import { createClient } from "@/lib/supabase/client";
import { isPdfBytes, MAX_PDF_BYTES, PDF_BUCKET } from "./pdf";
import type { PdfContent } from "./types";

export type PdfPasswordRequest = (incorrect: boolean, reply: (value: string | null) => void) => void;
export type PdfDocument = NonNullable<Awaited<ReturnType<typeof openPdf>>>;

export async function openPdf(file: Blob, requestPassword: PdfPasswordRequest) {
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
  let cancelled = false;
  task.onPassword = (update: (value: string | Error) => void, reason: number) => {
    requestPassword(reason === pdf.PasswordResponses.INCORRECT_PASSWORD, value => {
      cancelled = value === null;
      update(value ?? new Error("PDF 열기 취소"));
    });
  };
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    if (cancelled) return null;
    throw error;
  }
}

// 가져오기에서 확인한 문서를 직후의 뷰어 한 곳으로 넘긴다. 화면 이동이 중단되면 해제한다.
let imported: { path: string; file: File; doc: PdfDocument; timer: number } | undefined;

function discardImportedPdf() {
  if (!imported) return;
  window.clearTimeout(imported.timer);
  void imported.doc.loadingTask.destroy();
  imported = undefined;
}

export function takeImportedPdf(path: string) {
  if (!imported || imported.path !== path) return;
  const { file, doc, timer } = imported;
  window.clearTimeout(timer);
  imported = undefined;
  return { file, doc };
}

type ImportResult = { id: string } | { error: "tooLarge" | "invalid" | "failed" } | null;

export async function importPdf(file: File, folderId: string | null, requestPassword: PdfPasswordRequest): Promise<ImportResult> {
  if (file.size > MAX_PDF_BYTES) return { error: "tooLarge" };
  let doc: PdfDocument | null = null;
  try {
    if (!/\.pdf$/i.test(file.name) || !isPdfBytes(new Uint8Array(await file.slice(0, 5).arrayBuffer()))) {
      return { error: "invalid" };
    }
    doc = await openPdf(file, requestPassword);
    if (!doc) return null;
    const first = await doc.getPage(1);
    await first.getOperatorList();
  } catch {
    await doc?.loadingTask.destroy();
    return { error: "invalid" };
  }

  const result = await storePdf(file, folderId, doc.numPages);
  if ("error" in result) {
    await doc.loadingTask.destroy();
    return result;
  }
  discardImportedPdf();
  imported = { path: result.path, file, doc, timer: window.setTimeout(discardImportedPdf, 30_000) };
  return { id: result.id };
}

async function storePdf(file: File, folderId: string | null, pages: number):
  Promise<{ id: string; path: string } | { error: "failed" }> {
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
      if (check.data) return { id, path };
      if (!check.error) await bucket.remove([path]);
      return { error: "failed" };
    }
    return { id, path };
  } catch {
    return { error: "failed" };
  }
}
