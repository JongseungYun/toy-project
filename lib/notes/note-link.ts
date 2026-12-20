import { webAddress } from "./web-address";

export function noteHref(id: string) {
  return `/notes/${id}`;
}

export function linkedNoteId(href?: string | null) {
  return href?.match(/^\/notes\/([a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i)?.[1]?.toLowerCase() ?? null;
}

export function linkAddress(value: string) {
  const id = linkedNoteId(value);
  return id ? noteHref(id) : webAddress(value);
}
