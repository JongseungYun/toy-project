import type { SupabaseClient } from "@supabase/supabase-js";
import { BACKGROUND_BUCKET } from "./background";
import { BackupError, type decodeBackup } from "./backup-file";
import { prepareRestoreLinks } from "./backup-links";
import type { BackupRestored } from "./backup-types";

export type DecodedBackup = ReturnType<typeof decodeBackup>;

export async function restoreDecodedBackup(
  db: SupabaseClient, owner: string, { manifest, images }: DecodedBackup, restoreId: string, name: string,
): Promise<BackupRestored> {
  const paths = new Map(manifest.images.map(image => [
    image.path,
    `${owner}/backup-${restoreId}/${image.sha256}.${image.mime === "image/png" ? "png" : "jpg"}`,
  ]));
  // 미리보기 원본을 유지해야 응답 유실 후에도 같은 요청을 다시 보낼 수 있다.
  const notes: typeof manifest.notes = manifest.notes.map(note => note.background.kind === "image"
    ? { ...note, background: { kind: "image", path: paths.get(note.background.path)! } }
    : note);
  const input = { payload: prepareRestoreLinks({ ...manifest, notes }), restore_id: restoreId, folder_name: name };
  async function restore(checkOnly: boolean) {
    const { data, error, status } = await db.rpc("restore_note_backup", { ...input, check_only: checkOnly });
    if (error) throw new BackupError(status === 413 ? "transferLimit" : "restoreFailed");
    return data as BackupRestored | null;
  }
  const previous = await restore(true);
  if (previous) return previous;
  for (const image of manifest.images) {
    const { error } = await db.storage.from(BACKGROUND_BUCKET)
      .upload(paths.get(image.path)!, images[image.path], { contentType: image.mime, upsert: true });
    if (error) throw new BackupError(Number(error.status) === 413 ? "transferLimit" : "restoreFailed");
  }
  const result = await restore(false);
  if (!result) throw new BackupError("restoreFailed");
  return result;
}
