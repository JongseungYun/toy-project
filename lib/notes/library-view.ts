import type { ResolvedSort } from "./sort";

export type LibraryView = "folder" | "all" | "pinned";

export function resolveLibraryView(
  value: string | string[] | undefined,
): LibraryView {
  const view = Array.isArray(value) ? value[0] : value;
  return view === "all" || view === "pinned" ? view : "folder";
}

export function libraryHref(
  view: LibraryView,
  sort: ResolvedSort,
  folderId: string | null = null,
  tag = "",
): string {
  const params = new URLSearchParams({
    sort: sort.key,
    dir: sort.ascending ? "asc" : "desc",
  });
  if (view === "folder") {
    if (folderId) params.set("folder", folderId);
  } else params.set("view", view);
  if (view === "all" && tag) params.set("tag", tag);
  return `/?${params}`;
}

export function noteHref(
  id: string,
  view: LibraryView,
  sort: ResolvedSort,
  tag = "",
): string {
  if (view === "folder") return `/notes/${id}`;
  const params = new URLSearchParams({
    view,
    sort: sort.key,
    dir: sort.ascending ? "asc" : "desc",
  });
  if (view === "all" && tag) params.set("tag", tag);
  return `/notes/${id}?${params}`;
}
