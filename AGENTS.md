# Robotsguild Development Guidelines

Технический план от 23 декабря 2026 года. Реализация приложения ещё не начата.

## Active Technologies

- TypeScript 5.9.x, Node.js 24.x + Next.js 16.5.x App Router, React 19.3.x, React DOM 19.3.x, Zod 4.x, OpenAI Node SDK 7.x (001-meeting-summary)
- Vercel Functions, OpenAI Responses API с `gpt-6-luna`, Upstash Redis для временных счётчиков (001-meeting-summary)

## Project Structure

```text
app/                       Страница и форма
app/globals.css            Семантические переменные интерфейса
app/api/summarize/route.ts Серверный обработчик
lib/meeting.ts             Схемы и общая проверка текста
lib/server/                Модель и квоты
specs/001-meeting-summary/ Спецификация, план и контракты
```

## Commands

После создания манифеста и файла фиксации зависимостей использовать `npm ci`, для разработки — `npm run dev`, для производственной сборки и запуска — `npm run build` и `npm run start`. Переменные окружения описаны в [инструкции](specs/001-meeting-summary/quickstart.md).

## Code Style

Использовать строгий TypeScript. Держать серверные зависимости и секреты в серверной части. Не записывать расшифровки и результаты в постоянные хранилища или журналы. Интерфейс и результат на русском языке.

## Recent Changes

- 001-meeting-summary — подготовлен [план реализации](specs/001-meeting-summary/plan.md) и [контракт API](specs/001-meeting-summary/contracts/openapi.yaml).

<!-- MANUAL ADDITIONS START -->
<!-- MANUAL ADDITIONS END -->
