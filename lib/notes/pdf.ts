export const PDF_BUCKET = "note-pdfs";
export const MAX_PDF_BYTES = 20 * 1024 * 1024;

export function isPdfBytes(bytes: Uint8Array) {
  return String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
}
