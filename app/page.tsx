import type { Metadata } from "next";
import {
  FolderIcon,
  NotePencilIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { displayName } from "@/lib/account/profile";
import { imagePathsOf } from "@/lib/notes/background";
import { signBackgroundUrls } from "@/lib/notes/background-actions";
import { folderPath, listFolders, listAllFolders } from "@/lib/notes/folders";
import { resolveLibraryView } from "@/lib/notes/library-view";
import { listNotes, listNoteTags } from "@/lib/notes/queries";
import { tagFromParam } from "@/lib/notes/tags";
import { resolveSort } from "@/lib/notes/sort";
import { getMessages } from "@/lib/i18n/server";
import { FormatPicker } from "@/components/notes/format-picker";
import { LibraryShell } from "@/components/notes/library-shell";
import { ReadFailure } from "@/components/notes/read-failure";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: `${t.library.title} — ${t.app.name}` };
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{
    sort?: string;
    dir?: string;
    folder?: string;
    view?: string | string[];
    tag?: string | string[];
  }>;
}) {
  const { locale, t } = await getMessages();
  const params = await searchParams;
  const sort = resolveSort(params);
  const view = resolveLibraryView(params.view);
  const tag = view === "all" ? tagFromParam(params.tag) : "";
  const folderId = view === "folder" ? (params.folder ?? null) : null;

  // 서로 기다릴 이유가 없는 조회들이다. 한꺼번에 보내고 함께 받는다.
  const [name, pathResult, foldersResult, notesResult, allFoldersResult, tags] =
    await Promise.all([
      displayName(),
      folderPath(folderId, t.library.root),
      view === "folder"
        ? listFolders(folderId, sort)
        : Promise.resolve({ ok: true as const, data: [] }),
      listNotes(sort, folderId, view, tag),
      listAllFolders(),
      listNoteTags(),
    ]);
  if (
    !pathResult.ok ||
    !foldersResult.ok ||
    !notesResult.ok ||
    !allFoldersResult.ok
  )
    return <ReadFailure />;
  const crumbs = pathResult.data;
  const folders = foldersResult.data;
  const notes = notesResult.data;

  // 썸네일도 노트와 같은 배경을 입는다. 이미지 배경은 비공개 버킷에 있어
  // 서명된 주소가 필요하므로, 목록에 나온 것을 한 번에 받는다.
  const backgroundUrls = await signBackgroundUrls(imagePathsOf(notes));

  // 경로를 되짚지 못하면 사라졌거나 휴지통에 들어간 폴더다. 뿌리로 본다.
  const here = crumbs[crumbs.length - 1].id;
  const empty = folders.length === 0 && notes.length === 0;

  return (
    <LibraryShell
      displayName={name}
      t={t}
      locale={locale}
      crumbs={crumbs}
      folders={folders}
      notes={notes}
      sort={sort}
      backgroundUrls={backgroundUrls}
      view={view}
      tag={tag}
      tags={tags}
      folderLabels={allFoldersResult.data}
    >
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        {empty ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {here ? <FolderIcon /> : <PlusIcon />}
              </EmptyMedia>
              <EmptyTitle>
                {tag ? t.tags.empty : view === "pinned"
                  ? t.library.noPinned
                  : view === "all"
                    ? t.library.noNotes
                    : here
                      ? t.library.emptyFolderTitle
                      : t.library.emptyTitle}
              </EmptyTitle>
              <EmptyDescription>
                {tag ? t.tags.hint : view === "pinned" ? t.library.pinHint : t.library.emptyBody}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <FormatPicker variant="button" folderId={here} />
            </EmptyContent>
          </Empty>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <NotePencilIcon />
              </EmptyMedia>
              <EmptyTitle>{t.library.pickTitle}</EmptyTitle>
              <EmptyDescription>{t.library.pickBody}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </LibraryShell>
  );
}
