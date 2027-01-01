-- 在 Supabase 的 SQL Editor 里整段运行一次（重复运行也没问题）。

create table if not exists public.records (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  data jsonb,              -- null 表示已删除
  ts bigint not null,      -- 设备上的修改时间（毫秒）
  rev bigint not null,     -- 服务器版本号，用来只拉取新变化
  primary key (user_id, key)
);
create index if not exists records_user_rev on public.records (user_id, rev);
create sequence if not exists public.records_rev;

-- 每个账号只能读写自己的数据；未登录的人什么都看不到
alter table public.records enable row level security;
drop policy if exists "own records" on public.records;
create policy "own records" on public.records for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.records from anon, authenticated;
revoke all on sequence public.records_rev from anon, authenticated;
grant select, insert, update on public.records to authenticated;
grant usage on sequence public.records_rev to authenticated;

-- 一次请求完成上传和拉取。同一条记录以后改的为准。
create or replace function public.sync(since bigint, changes jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then raise exception 'not logged in'; end if;
  -- 同一账号的同步排队执行，保证不会漏掉版本号
  perform pg_advisory_xact_lock(hashtext(me::text));

  insert into public.records as r (user_id, key, data, ts, rev)
  select me, c->>'key', nullif(c->'data', 'null'::jsonb), (c->>'ts')::bigint, nextval('public.records_rev')
  from jsonb_array_elements(changes) c
  on conflict (user_id, key) do update
    set data = excluded.data, ts = excluded.ts, rev = excluded.rev
    where excluded.ts > r.ts;

  select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'data', x.data, 'ts', x.ts, 'rev', x.rev) order by x.rev), '[]'::jsonb)
  into result
  from (select * from public.records q where q.user_id = me and q.rev > since order by q.rev limit 1000) x;
  return result;
end $$;
revoke execute on function public.sync(bigint, jsonb) from public, anon;
grant execute on function public.sync(bigint, jsonb) to authenticated;
