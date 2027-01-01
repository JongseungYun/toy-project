import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { decodeBackup } from "../lib/notes/backup-file";
import { signUpAndEnter } from "./support/account";
import { backupAccount, backupRest, backupUrl } from "./support/backup";

test("8 MB 이상인 운영 형식 ZIP을 다운로드하고 원본과 같은 내용으로 복원한다", async ({ page, request }, info) => {
  test.setTimeout(180_000);
  const account = await backupAccount(request, await signUpAndEnter(page));
  const rest = backupRest(request, account);
  const storage = backupUrl() + "/storage/v1/object";
  const paths = new Set<string>();
  const originals = [];
  const sha256 = (bytes: Buffer | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const expected = new Map<string, string>();
  const ids = [randomUUID(), randomUUID()];
  try {
    for (const index of [1, 2]) {
      // 이미 압축된 실제 PNG로 ZIP을 채워 압축 전후 크기가 크게 달라지지 않게 한다.
      const png = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 1170; canvas.height = 1180;
        const context = canvas.getContext("2d")!;
        const image = context.createImageData(canvas.width, canvas.height);
        for (let i = 0; i < image.data.length; i += 65536)
          crypto.getRandomValues(image.data.subarray(i, i + 65536));
        for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
        context.putImageData(image, 0, 0);
        return canvas.toDataURL("image/png").split(",")[1];
      });
      const bytes = Buffer.from(png, "base64");
      const path = `${account.id}/${randomUUID()}.png`;
      const uploaded = await request.post(`${storage}/note-backgrounds/${path}`, {
        headers: { ...account.headers, "Content-Type": "image/png" }, data: bytes,
      });
      expect(uploaded.ok()).toBe(true);
      paths.add(path);
      const title = `대용량 ZIP 검증 ${index}`;
      expected.set(title, sha256(bytes));
      const [note] = await rest.insert("notes", {
        id: ids[index - 1], owner_id: account.id, title, format: "markdown",
        content: { source: `# ${title}\n\n[다른 노트](/notes/${ids[2 - index]})`, viewer: true },
        is_pinned: true, background: { kind: "image", path },
      });
      originals.push(note);
    }
    await page.goto("/settings");
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "전체 백업 다운로드" }).click();
    const zipPath = info.outputPath("large-backup.zip");
    await (await downloading).saveAs(zipPath);
    const file = await readFile(zipPath);
    expect(file.length).toBeGreaterThan(8_000_000);
    const { manifest, images } = decodeBackup(file);
    expect(manifest.images).toHaveLength(2);
    for (const note of manifest.notes) {
      expect(note.background.kind === "image" && sha256(images[note.background.path])).toBe(expected.get(note.title));
    }
    const zipPosts: string[] = [];
    page.on("request", req => {
      if (req.method() === "POST" && new URL(req.url()).pathname.startsWith("/api/backup")) zipPosts.push(req.url());
    });
    await page.getByLabel("백업 파일", { exact: true }).setInputFiles({ name: "large.zip", mimeType: "application/zip", buffer: file });
    await expect(page.getByTestId("backup-summary")).toBeVisible();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    expect(await rest.rows("notes")).toHaveLength(2);
    expect(await rest.rows("folders")).toHaveLength(0);
    await page.getByRole("button", { name: "복원 내용 확인" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "복원하기" }).click();
    await expect(page.getByTestId("backup-success")).toBeVisible({ timeout: 60000 });
    expect(zipPosts).toEqual([]);
    const [root] = await rest.rows("folders");
    const notes = await rest.rows("notes");
    expect(notes).toHaveLength(4);
    for (const note of originals) expect(notes).toContainEqual(note);
    const copies = notes.filter((n: { folder_id: string }) => n.folder_id === root.id);
    expect(copies).toHaveLength(2);
    for (const copy of copies) {
      expect(copy.is_pinned).toBe(true);
      const other = copies.find((note: { id: string }) => note.id !== copy.id);
      expect(copy.content.source).toBe(`# ${copy.title}\n\n[다른 노트](/notes/${other.id})`);
      const image = await request.get(`${storage}/authenticated/note-backgrounds/${copy.background.path}`, { headers: account.headers });
      expect(image.ok()).toBe(true);
      expect(sha256(await image.body())).toBe(expected.get(copy.title));
    }
    await page.getByRole("button", { name: "복원 폴더 열기" }).click();
    for (const note of originals) await expect(page.getByRole("link").filter({ hasText: note.title }).first()).toBeVisible();
    console.log(`대용량 ZIP 검증: ${file.length}바이트, 원본 2개·복원본 2개`);
  } finally {
    const notes = await rest.rows("notes");
    const folderIds = new Set<string>();
    for (const n of notes) {
      expect(n.owner_id).toBe(account.id);
      expect(expected.has(n.title)).toBe(true);
      paths.add(n.background.path);
      if (n.folder_id) folderIds.add(n.folder_id);
    }
    for (const path of paths) expect(path.startsWith(account.id + "/")).toBe(true);
    if (paths.size) expect((await request.delete(storage + "/note-backgrounds", {
      headers: account.headers, data: { prefixes: [...paths] },
    })).ok()).toBe(true);
    for (const [table, ids] of [["notes", notes.map((n: { id: string }) => n.id)], ["folders", [...folderIds]]] as const) {
      if (ids.length) expect((await request.delete(`${backupUrl()}/rest/v1/${table}?owner_id=eq.${account.id}&id=in.(${ids.join(",")})`, { headers: account.headers })).ok()).toBe(true);
    }
  }
});
