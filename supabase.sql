-- Выполни один раз в Supabase → SQL Editor → New query → Run
create table if not exists notes (
  id text primary key,
  text text not null check (char_length(text) between 1 and 280),
  created_at timestamptz not null default now()
);

create index if not exists notes_created_at_idx on notes (created_at);

alter table notes enable row level security;

drop policy if exists "public read" on notes;
drop policy if exists "public insert" on notes;

-- Читать и добавлять может любой посетитель сайта (ключ publishable/anon).
create policy "public read" on notes for select to anon using (true);
create policy "public insert" on notes for insert to anon with check (true);

-- Удаление через anon запрещено: старые записи просто не показываются.
-- Почистить их вручную можно так:
-- delete from notes where created_at < now() - interval '7 days';
