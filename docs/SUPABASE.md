# Подключение облака (Supabase)

Без этих настроек приложение работает только локально, карточка «Аккаунт» скрыта.

## 1. Проект
[supabase.com/dashboard](https://supabase.com/dashboard) → **New project** → имя `pesadrama`, регион **East US (North Virginia)**. Регион потом сменить нельзя.

## 2. Таблица
**SQL Editor → New query** → вставить целиком `supabase/migrations/001_journal_records.sql` → **Run**.

## 3. Вход по коду из письма
**Authentication → Email Templates**: в шаблонах **Magic Link** и **Confirm signup** заменить ссылку на код:

```html
<h2>PesaDrama</h2>
<p>Your sign-in code: <strong>{{ .Token }}</strong></p>
```

Нужны оба шаблона: новым пользователям уходит «Confirm signup», остальным — «Magic Link». Если редактирование шаблонов недоступно, сначала подключите свой SMTP.

Встроенная почта Supabase годится только для проверки (несколько писем в час). Перед публичным запуском подключите SMTP (Resend, Postmark и т. п.) в настройках Authentication.

## 4. Ключи
**Project Settings → API Keys**: Project URL и publishable (или anon) key. Ключ `service_role` / secret во frontend использовать нельзя.

- **Локально:** скопировать `.env.example` в `.env.local`, заполнить, перезапустить `npm run dev`.
- **GitHub Pages:** репозиторий → **Settings → Secrets and variables → Actions → Variables** → `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY`, затем запустить деплой заново.

## 5. Проверка
1. Настройки → Аккаунт → войти по коду, увидеть «Сохранено в облаке».
2. Создать тег и запись; в Supabase **Table Editor → journal_records** должны появиться строки.
3. Войти в другом браузере: тег и запись должны появиться там.

## Переезд на свой бэкенд
1. Реализовать интерфейс `SyncBackend` (`src/sync/types.ts`): вход, `push`, `pull`. Правила сервера: строки изолированы по пользователю, побеждает больший `changedAt`, удаления хранятся как `deleted: true`, `pull` отдаёт всё новее курсора.
2. Выбрать новую реализацию в `src/sync/index.ts`.
3. Перенести таблицу `journal_records` (обычный Postgres) и пользователей, сохранив их `id`. Экраны и `engine.ts` не меняются.
