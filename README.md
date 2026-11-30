# Алтарь

3D-алтарь: записка становится свечкой на общем алтаре, свечка тает и гаснет за 7 дней. В интерфейсе только алтарь и одна строка ввода.

## Как устроено

- Один статический `index.html` + `vendor/three.min.js` (Three.js лежит локально).
- Данные — напрямую в Supabase через REST, без своего сервера. В `index.html` задан `SUPABASE_URL` и публичный `SUPABASE_KEY` (publishable/anon).
- Хостинг — GitHub Pages. Никакого Render, Node.js и баз данных на сервере.

## Настройка (один раз)

1. В Supabase → **SQL Editor** выполнить `supabase.sql` (создаст таблицу и политики).
2. В Supabase → **Project Settings → API** скопировать **Project URL** и **publishable/anon** key.
3. Вставить их в `index.html`:

```js
const SUPABASE_URL = 'https://<project-ref>.supabase.co';
const SUPABASE_KEY = '<publishable-key>';
```

4. Запушить в GitHub.
5. В репозитории: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, ветка `main`, папка `/ (root)`. Сайт будет на `https://<user>.github.io/<repo>/`.

## Локальный просмотр

Открывать `index.html` лучше не через `file://`, а через любой статический сервер, например:

```bash
npx --yes serve .
# или
python -m http.server 8000
```

## Поведение

- Высота свечки = оставшееся время жизни (7 дней), пламя мигает, по истечении свечка исчезает.
- Клик по свечке показывает текст записки.
- Записки старше 7 дней не запрашиваются; физически удалить их можно SQL-запросом из конца `supabase.sql`.
