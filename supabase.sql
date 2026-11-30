-- Supabase → SQL Editor → New query → вставить целиком → Run. Нужно один раз.
-- Повторный запуск безопасен.

create table if not exists notes (
  id text primary key,
  text text not null check (char_length(text) between 1 and 280),
  created_at timestamptz not null default now()
);

create index if not exists notes_created_at_idx on notes (created_at);

alter table notes enable row level security;

drop policy if exists "public read" on notes;
drop policy if exists "public insert" on notes;

-- Любой посетитель сайта может читать и добавлять записки (ключ publishable/anon).
create policy "public read" on notes for select to anon using (true);
create policy "public insert" on notes for insert to anon with check (true);

grant select, insert on notes to anon;

-- Время записи всегда ставит сервер: свечка горит ровно 7 дней, подделать нельзя.
create or replace function notes_stamp() returns trigger
language plpgsql as $$
begin
  new.created_at := now();
  return new;
end $$;

drop trigger if exists notes_stamp on notes;
create trigger notes_stamp before insert on notes
for each row execute function notes_stamp();
