# ECO-SERVICE Control Room + Mobile MVP

Репозиторий содержит web-панель управления, backend-API и mobile MVP для сценариев ECO-SERVICE.

## Актуальные документы

- [Единое ТЗ и Pipeline](docs/eco-service-combined-spec.md)
- [Gap-анализ MVP](docs/eco-service-mvp-gap-analysis.md)
- [Доменная модель (этап 1)](docs/eco-service-stage-1-domain-model.md)
- [Матрица покрытия ТЗ тестами](docs/eco-service-test-coverage-matrix.md)
- [Backend API](docs/backend-api.md)
- [Скрипт демо этапа 2](docs/phase-2-demo-script.md)

## Что уже есть в MVP

- web control room на Next.js;
- базовые API-модули для intake, routing и аналитики;
- mobile MVP на Expo для ролей клиента и специалиста;
- demo-маршрутизация лидов и заявок;
- базовые smoke/E2E проверки.

## Быстрый запуск web + API

```bash
npm run dev
```

После старта откройте: [http://localhost:3000](http://localhost:3000).

## Режим "как готовый проект" (без ручных консолей)

Одна команда запускает API + web в фоне и открывает страницы.
Скрипт сам:
- проверяет Node/npm/Docker;
- поднимает (или создает) `eco-postgres`, `eco-redis`, `eco-minio`;
- проверяет базовую схему БД и при необходимости применяет SQL из `db/init`;
- чистит зависшие dev-процессы этого проекта на портах `3020/3000/8081`.

```bash
npm run demo:doctor
```

Проверка готовности окружения (добавьте `:mobile`, если нужен Expo web):

```bash
npm run demo:doctor:mobile
```

Запуск:

```bash
npm run demo:start
```

Если нужен еще mobile-web (`http://localhost:8081`):

```bash
npm run demo:start:mobile
```

Остановка фоновых процессов:

```bash
npm run demo:stop
```

Остановка процессов + Docker контейнеров:

```bash
npm run demo:stop:all
```

Для запуска без терминала можно использовать файлы двойным кликом:
- `start-ready.bat` (старт API + web + mobile-web)
- `stop-ready.bat` (остановка всего, включая Docker)

## Запуск mobile

Из корня репозитория:

```bash
npm run mobile:web
```

Или из папки приложения:

```bash
cd apps/mobile
npm run web
```

Нативные сборки:

```bash
npm run mobile:ios
npm run mobile:android
```

## Проверка проекта

```bash
npm run lint
npm run build
npm run test:e2e
npm run mobile:typecheck
```

## Текущий фокус

Следующий практический шаг: убрать demo-зависимости, довести backend до production-контура и подключить реальные интеграции WhatsApp/SMS/telephony/AI.
