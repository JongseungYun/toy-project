-- 원본 PDF는 별도 비공개 버킷에 보관한다. 제목 이력은 같은 파일 경로를 참조한다.
begin;

alter table public.notes
  drop constraint if exists notes_format_check,
  drop constraint if exists notes_pdf_check;
alter table public.notes
  add constraint notes_format_check check (format in ('doc','markdown','canvas','pdf')),
  add constraint notes_pdf_check check (format <> 'pdf' or (
    share_token is null and shared_at is null
    and coalesce(content->>'path', '') like owner_id::text || '/%.pdf'
  ));
alter table public.note_revisions drop constraint if exists note_revisions_format_check;
alter table public.note_revisions
  add constraint note_revisions_format_check check (format in ('doc','markdown','canvas','pdf'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('note-pdfs', 'note-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- INSERT와 SELECT는 가져오기·열기, UPDATE는 ZIP 복원 재시도, DELETE는 영구 삭제에 필요하다.
drop policy if exists note_pdfs_own on storage.objects;
create policy note_pdfs_own on storage.objects for all to authenticated
  using (bucket_id = 'note-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'note-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
