-- ZIP 파일 형식은 그대로다. 내부 링크가 있는 경우에만 복원 요청 버전 2를 쓴다.
-- 기존 앱의 버전 1 요청과 재시도 영수증도 계속 지원한다.
begin;

-- 앱에서 확인한 링크의 ID만 분리해 [앞 문구, 원본 ID, 중간 문구, 원본 ID, 끝 문구]로 전달한다.
-- DB가 부여한 새 ID를 순서대로 끼워 넣는다. 본문 전체를 검색·치환하지 않는다.
create or replace function amu_note_private.restore_link_content(
  note_format text, body jsonb, note_map jsonb
) returns jsonb language plpgsql immutable security invoker set search_path = '' as $$
declare
  field_name text := case note_format when 'doc' then 'html' when 'markdown' then 'source' end;
  parts jsonb;
  restored text;
begin
  if field_name is null then return body; end if;
  parts := body->field_name;
  if jsonb_typeof(parts) is distinct from 'array' then return body; end if;
  if jsonb_array_length(parts) % 2 <> 1 then raise exception '잘못된 내부 링크입니다.'; end if;

  select string_agg(case when pos % 2 = 1 then part else note_map->>part end, '' order by pos)
    into restored
    from jsonb_array_elements_text(parts) with ordinality as segments(part, pos)
    having bool_and(part is not null and (pos % 2 = 1 or note_map ? part));
  if restored is null then raise exception '잘못된 내부 링크입니다.'; end if;
  return jsonb_set(body, array[field_name], to_jsonb(restored));
end;
$$;
revoke all on function amu_note_private.restore_link_content(text, jsonb, jsonb) from public, anon, authenticated;

create or replace function amu_note_private.restore_note_backup(
  payload jsonb, restore_id uuid, folder_name text, check_only boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  digest text := md5(payload::text);
  receipt amu_note_private.backup_restores;
  folder_map jsonb;
  note_map jsonb;
  all_map jsonb;
  outcome jsonb;
begin
  if actor is null then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  -- 같은 요청의 재시도가 동시에 도착해도 복사본은 한 번만 만든다.
  perform pg_advisory_xact_lock(hashtextextended(actor::text || restore_id::text, 0));
  select * into receipt from amu_note_private.backup_restores r where r.id = restore_id and r.owner_id = actor;
  if found then
    if receipt.payload_hash <> digest then raise exception '다른 백업의 요청입니다.'; end if;
    return receipt.result;
  end if;
  if check_only then return null; end if;
  if payload->>'format' is distinct from 'amu-note-backup' or coalesce(payload->>'version', '') not in ('1', '2')
    or jsonb_typeof(payload->'folders') is distinct from 'array'
    or jsonb_typeof(payload->'notes') is distinct from 'array'
    or jsonb_typeof(payload->'revisions') is distinct from 'array' then
    raise exception '지원하지 않는 백업입니다.';
  end if;

  select coalesce(jsonb_object_agg(f->>'id', gen_random_uuid()::text), '{}') into folder_map
    from jsonb_array_elements(payload->'folders') f;
  select coalesce(jsonb_object_agg(n->>'id', gen_random_uuid()::text), '{}') into note_map
    from jsonb_array_elements(payload->'notes') n;
  all_map := folder_map || note_map;
  if exists (select 1 from jsonb_array_elements(payload->'folders') f
      where (f->>'parent_id' is not null and not folder_map ? (f->>'parent_id'))
        or (f->>'trash_root_id' is not null and not all_map ? (f->>'trash_root_id')))
    or exists (select 1 from jsonb_array_elements(payload->'notes') n
      where (n->>'folder_id' is not null and not folder_map ? (n->>'folder_id'))
        or (n->>'trash_root_id' is not null and not all_map ? (n->>'trash_root_id'))
        or (n->>'version')::integer < 1
        or (n->'background'->>'kind' = 'image' and
          left(n->'background'->>'path', length(actor::text) + 1) is distinct from actor::text || '/'))
    or exists (select 1 from jsonb_array_elements(payload->'revisions') r
      where not note_map ? (r->>'note_id')
        or not exists (select 1 from jsonb_array_elements(payload->'notes') n
          where n->>'id' = r->>'note_id' and n->>'format' = r->>'format'
            and (r->>'version')::integer >= 1 and (r->>'version')::integer < (n->>'version')::integer))
    or exists (select 1 from jsonb_array_elements(payload->'revisions') r
      group by r->>'note_id' having count(*) > 50) then
    raise exception '백업의 참조 또는 버전이 올바르지 않습니다.';
  end if;

  insert into public.folders(id, owner_id, name) values (restore_id, actor, folder_name);
  insert into public.folders(id, owner_id, parent_id, name, created_at, updated_at, deleted_at, trash_root_id)
    select (folder_map->>(f->>'id'))::uuid, actor,
      coalesce((folder_map->>(f->>'parent_id'))::uuid, restore_id), f->>'name',
      (f->>'created_at')::timestamptz, (f->>'updated_at')::timestamptz,
      (f->>'deleted_at')::timestamptz, (all_map->>(f->>'trash_root_id'))::uuid
    from jsonb_array_elements(payload->'folders') f;
  insert into public.notes(id, owner_id, folder_id, format, title, content, preview, version,
    is_pinned, tags, background, created_at, updated_at, deleted_at, trash_root_id)
    select (note_map->>(n->>'id'))::uuid, actor,
      coalesce((folder_map->>(n->>'folder_id'))::uuid, restore_id), n->>'format', n->>'title',
      amu_note_private.restore_link_content(n->>'format', n->'content', note_map), n->>'preview', (n->>'version')::integer, (n->>'is_pinned')::boolean,
      array(select jsonb_array_elements_text(n->'tags')),
      n->'background', (n->>'created_at')::timestamptz, (n->>'updated_at')::timestamptz,
      (n->>'deleted_at')::timestamptz, (all_map->>(n->>'trash_root_id'))::uuid
    from jsonb_array_elements(payload->'notes') n;
  insert into public.note_revisions(note_id, owner_id, format, title, content, preview, version, kind, saved_at, created_at)
    select (note_map->>(r->>'note_id'))::uuid, actor, r->>'format', r->>'title',
      amu_note_private.restore_link_content(r->>'format', r->'content', note_map),
      r->>'preview', (r->>'version')::integer, r->>'kind',
      (r->>'saved_at')::timestamptz, (r->>'created_at')::timestamptz
    from jsonb_array_elements(payload->'revisions') r;

  outcome := jsonb_build_object('root_id', restore_id, 'name', folder_name);
  insert into amu_note_private.backup_restores(id, owner_id, payload_hash, result)
    values (restore_id, actor, digest, outcome);
  return outcome;
end;
$$;

commit;
