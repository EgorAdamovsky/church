-- Выполни это в Supabase → SQL Editor → New query → Run
create table if not exists notes (
  id text primary key,
  text text not null check (char_length(text) between 1 and 280),
  created_at timestamptz not null default now()
);

create index if not exists notes_created_at_idx on notes (created_at);

-- RLS оставляем включённым: сервер использует service_role key и обходит политики.
alter table notes enable row level security;

-- Если вместо service_role решишь использовать anon key, раскомментируй политики:
-- create policy "anon select" on notes for select to anon using (true);
-- create policy "anon insert" on notes for insert to anon with check (true);
-- create policy "anon delete" on notes for delete to anon using (true);
