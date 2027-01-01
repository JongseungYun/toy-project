import type { CanvasElement } from "@/lib/notes/canvas";

// 노트의 형식과 저장 모양. 데이터베이스의 public.notes와 짝을 이룬다.

export const NOTE_FORMATS = ["doc", "markdown", "canvas", "pdf"] as const;

export type NoteFormat = (typeof NOTE_FORMATS)[number];
export type WritableFormat = Exclude<NoteFormat, "pdf">;

export function isNoteFormat(value: unknown): value is NoteFormat {
  return NOTE_FORMATS.includes(value as NoteFormat);
}

// 형식마다 content의 모양이 다르다. 지금은 일반 문서만 쓰고,
// Markdown은 03이, 그림판은 04가 자기 모양을 더한다.
export interface DocContent {
  html: string;
}

export interface MarkdownContent {
  source: string;
  /** 뷰어를 켜 두었는지. 노트마다 기억한다. */
  viewer: boolean;
}

export interface CanvasContent {
  elements: CanvasElement[];
}

export interface PdfContent {
  path: string;
  fileName: string;
  pages: number;
  size: number;
}

export type NoteContent =
  | PdfContent
  | DocContent
  | MarkdownContent
  | CanvasContent
  | Record<string, unknown>;

export interface Note {
  id: string;
  /** 개인 편집 화면의 브라우저 초안을 계정별로 나누는 식별자. */
  ownerId?: string;
  format: NoteFormat;
  title: string;
  preview: string;
  content: NoteContent;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** 담겨 있는 폴더. null이면 보관함 뿌리에 있다. */
  folderId?: string | null;
  /** 보관함에서 자주 여는 노트. 본문 편집 버전과는 별개다. */
  isPinned?: boolean;
  tags?: string[];
  /** 노트마다 하나. { kind: 'color' } 또는 { kind: 'image' }. */
  background?: unknown;
  /** 읽기 전용 공유 링크의 열쇠. null이면 지금 공유하고 있지 않다. */
  shareToken?: string | null;
}

// 목록에 필요한 만큼만 담는다. 본문 전체는 노트를 열 때 읽는다.
export type NoteSummary = Omit<Note, "content">;
