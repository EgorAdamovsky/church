# Алтарь

3D-алтарь: записка становится свечкой на общем алтаре, свечка тает и гаснет за 7 дней. На экране только алтарь и одна строка ввода.

## Из чего состоит

- `index.html` — весь сайт (Three.js + логика).
- `vendor/three.min.js` — Three.js локально, без CDN.
- `supabase.sql` — таблица и права доступа, выполняется один раз.
- Хостинг: GitHub Pages. Хранилище: Supabase. Больше ничего нет: своего сервера, Node.js и сборки не нужно.

## Настройка (один раз)

1. **Supabase** → SQL Editor → New query → вставить `supabase.sql` → Run.
2. **Supabase** → Project Settings → API Keys → скопировать publishable key (`sb_publishable_...`) и вставить в `index.html`:
   ```js
   const SUPABASE_KEY = '...';
   ```
3. **GitHub** → репозиторий → Settings → General → внизу Change visibility → Public (для бесплатных Pages репозиторий должен быть публичным; ключ Supabase публичный по своей природе).
4. **GitHub** → Settings → Pages → Source: Deploy from a branch → ветка `main`, папка `/ (root)`.

Через минуту сайт будет на `https://<логин>.github.io/church/`.

## Локальный просмотр

```bash
npx --yes serve .
```

Открывать `file://` нельзя — нужен http-сервер.

## Поведение

- Высота свечки = остаток от 7 дней; пламя мигает, по истечении свечка исчезает.
- Клик по свечке показывает текст записки.
- Записки старше 7 дней не запрашиваются, но остаются в таблице. Почистить:
  ```sql
  delete from notes where created_at < now() - interval '7 days';
  ```
