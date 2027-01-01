"use client";

import { useState, useTransition } from "react";
import { FolderOpenIcon, TrashIcon } from "@phosphor-icons/react";
import { moveNote, trashNote } from "@/lib/notes/folder-actions";
import { setNoteBackground } from "@/lib/notes/background-actions";
import type { NoteBackground } from "@/lib/notes/background";
import { BackgroundPicker } from "@/components/notes/background-picker";
import { ShareButton } from "@/components/notes/share-button";
import { PinButton } from "@/components/notes/pin-button";
import { NoteTags } from "@/components/notes/note-tags";
import { useMessages } from "@/components/i18n-provider";
import { MoveFolderDialog } from "@/components/notes/move-folder-dialog";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/**
 * 노트 머리말의 배경·공유·폴더·휴지통 도구. 프로토타입의 머리말에 있는 휴지통
 * 버튼에, 노트를 다른 폴더로 옮기는 자리와 읽기 전용 링크를 함께 둔다.
 */
export function NoteActions({
  noteId,
  folderId,
  folders,
  background,
  shareToken,
  pinned,
  tags,
  availableTags,
  pdf = false,
}: {
  noteId: string;
  folderId: string | null;
  folders: { id: string; label: string }[];
  background: NoteBackground;
  /** 지금 공유 중이면 그 열쇠. 없으면 아직 링크를 열지 않은 노트다. */
  shareToken: string | null;
  pinned: boolean;
  tags: string[];
  availableTags: string[] | null;
  pdf?: boolean;
}) {
  const t = useMessages();
  const [moving, setMoving] = useState(false);
  const [pending, startTransition] = useTransition();


  function move(to: string | null) {
    startTransition(async () => {
      await moveNote(noteId, to);
      setMoving(false);
    });
  }

  return (
    <>
      <PinButton noteId={noteId} pinned={pinned} />
      <NoteTags noteId={noteId} tags={tags} available={availableTags} />
      {!pdf && <BackgroundPicker
        background={background}
        onChange={(next) => setNoteBackground(noteId, next)}
      />}

      {!pdf && <ShareButton noteId={noteId} shareToken={shareToken} />}

      <Button
        variant="outline"
        size="icon-sm"
        aria-label={t.folder.moveNote}
        title={t.folder.moveNote}
        onClick={() => setMoving(true)}
      >
        <FolderOpenIcon />
      </Button>

      <AlertDialog>
        <AlertDialogTrigger
          render={
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t.folder.sendToTrash}
              title={t.folder.sendToTrash}
            >
              <TrashIcon />
            </Button>
          }
        />
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.trash.trashNoteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.trash.trashNoteBody}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.trash.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                startTransition(async () => void (await trashNote(noteId)))
              }
            >
              {t.folder.sendToTrash}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MoveFolderDialog open={moving} onOpenChange={setMoving} folders={folders}
        currentFolder={folderId} pending={pending} onMove={move} />
    </>
  );
}
