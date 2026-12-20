export const TAG_LENGTH = 32;

export function normalizeTag(value: string) {
  return value.normalize("NFC").trim().replace(/^[#\s]+/u, "").replace(/\s+/gu, " ");
}

export function tagFromParam(value: string | string[] | undefined) {
  if (typeof value !== "string") return "";
  const tag = normalizeTag(value);
  return tag.length <= TAG_LENGTH ? tag : "";
}

export function hasTag(tags: string[], tag: string) {
  return tags.some(label => label.toLowerCase() === tag.toLowerCase());
}
