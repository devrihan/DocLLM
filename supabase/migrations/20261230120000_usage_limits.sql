-- Daily usage limits for DocLLM. Everything is prefixed or in its own schema,
-- so it can share a database with another app.
create schema if not exists docllm_private;
revoke all on schema docllm_private from public;

-- Edit these rows to change the limits. No deploy is needed.
create table docllm_private.limits (
  kind text primary key,
  per_user int not null check (per_user >= 0),  -- one person, per day
  total int not null check (total >= 0)         -- everyone together, per day
);
insert into docllm_private.limits (kind, per_user, total) values
  ('chat', 40, 400),
  ('study', 6, 60),
  ('podcast', 2, 20),
  ('speak', 20, 150),
  ('embed', 100, 1000),
  ('page', 20, 300);

create table docllm_private.usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null references docllm_private.limits (kind),
  used int not null,
  primary key (user_id, day, kind)
);

create table docllm_private.totals (
  day date not null,
  kind text not null references docllm_private.limits (kind),
  used int not null,
  primary key (day, kind)
);

-- Only the functions below can reach these tables.
alter table docllm_private.limits enable row level security;
alter table docllm_private.usage enable row level security;
alter table docllm_private.totals enable row level security;

-- Counts one use for the signed-in person, or says which limit was reached.
-- Calling it directly can only spend the caller's own allowance.
create function public.docllm_use(p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  today date := (now() at time zone 'utc')::date;
  cap docllm_private.limits;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- The project may allow other sign-ups, such as throwaway email addresses.
  if not coalesce((select auth.jwt()) -> 'app_metadata' -> 'providers' ? 'google', false) then
    return 'provider';
  end if;
  select * into cap from docllm_private.limits where kind = p_kind;
  if not found then
    raise exception 'unknown kind';
  end if;

  if cap.per_user = 0 then return 'user'; end if;
  insert into docllm_private.usage as u (user_id, day, kind, used)
  values (me, today, p_kind, 1)
  on conflict (user_id, day, kind) do update set used = u.used + 1
  where u.used < cap.per_user;
  if not found then return 'user'; end if;

  if cap.total > 0 then
    insert into docllm_private.totals as t (day, kind, used)
    values (today, p_kind, 1)
    on conflict (day, kind) do update set used = t.used + 1
    where t.used < cap.total;
  end if;
  if cap.total = 0 or not found then
    update docllm_private.usage set used = used - 1
    where user_id = me and day = today and kind = p_kind;
    return 'total';
  end if;

  delete from docllm_private.usage where user_id = me and day < today - 30;
  return 'ok';
end $$;

-- What the signed-in person has used today.
create function public.docllm_usage() returns table (kind text, used int, per_user int)
language sql stable security definer set search_path = '' as $$
  select l.kind, coalesce(u.used, 0), l.per_user
  from docllm_private.limits l
  left join docllm_private.usage u
    on u.kind = l.kind
    and u.user_id = (select auth.uid())
    and u.day = (now() at time zone 'utc')::date
  where (select auth.uid()) is not null
$$;

revoke execute on function public.docllm_use(text), public.docllm_usage() from public, anon;
grant execute on function public.docllm_use(text), public.docllm_usage() to authenticated;
