# ECO-SERVICE: скрипт демо этапа 2

## Что уже входит во 2 этап

- backend API для заказов, категорий и арендаторов
- движок маршрутизации
- тайм-ауты и эскалации
- backend WebSocket chat flow
- admin flow для routing rules и categories
- backend test scripts для ключевых сценариев

## Что запустить перед показом

Самый быстрый вариант:

```powershell
.\scripts\run-phase-2-demo.ps1
```

Если нужно сразу прогнать backend сценарии фазы 2:

```powershell
.\scripts\run-phase-2-demo.ps1 -RunChecks
```

### 1. Инфраструктура

```powershell
docker start eco-postgres eco-redis eco-minio
```

### 2. Backend

```powershell
npm --prefix apps/api run start:dev
```

Проверка:

- `http://localhost:3020/api/v1/health`
- `http://localhost:3020/api/v1/config/integrations`

### 3. Web-админка

```powershell
npm run dev
```

Открыть:

- `http://localhost:3000`
- `http://localhost:3000/routing`
- `http://localhost:3000/analytics`
- `http://localhost:3000/audit`

## Что говорить на демо

### Вступление

`Во втором этапе реализовано backend-ядро системы: CRUD по основным сущностям, движок маршрутизации заявок, каскадные правила, тайм-ауты и автоэскалация. Дополнительно подготовлены и проверены backend chat flow и административные сценарии для настройки маршрутизации.`

### Главная страница

`На главном экране показана текущая рабочая зона администратора. Отсюда можно перейти к квалификации, очереди, маршрутизации, аналитике и QC.`

### Экран маршрутизации

`Здесь администратор управляет логикой распределения заявок: включает и выключает правила, задает приоритеты и следит за текущим SLA по активным исполнителям.`

`Во втором этапе уже работает sequential и broadcast распределение, а также тайм-ауты и эскалация.`

### Экран аналитики

`Здесь отображаются реальные backend-метрики по заказам, клиентам, каналам и специалистам. Это не статическая верстка, а данные, которые backend уже агрегирует.`

### Экран Audit / QC

`На этом экране виден журнал backend-событий и очередь QC. Здесь же доступны ручные действия по QC-сценариям.`

## Что показать руками

### 1. Проверка health

Открыть:

- `http://localhost:3020/api/v1/health`

Что сказать:

`Сначала показываю, что backend поднят и отвечает.`

### 2. Проверка categories CRUD

#### Создать категорию

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:3020/api/v1/categories" `
  -ContentType "application/json" `
  -Body '{"name":"Тестовая категория","slug":"test-category-demo","kind":"service"}'
```

Что сказать:

`Сейчас создаю новую категорию через backend API. Если backend работает корректно, он возвращает созданную запись с id и активным статусом.`

#### Обновить категорию

```powershell
Invoke-RestMethod `
  -Method Patch `
  -Uri "http://localhost:3020/api/v1/categories/ID_КАТЕГОРИИ" `
  -ContentType "application/json" `
  -Body '{"name":"Обновленная категория"}'
```

Что сказать:

`Теперь обновляю эту же категорию. Это проверяет, что сущность можно не только создать, но и изменить через API.`

#### Деактивировать категорию

```powershell
Invoke-RestMethod `
  -Method Delete `
  -Uri "http://localhost:3020/api/v1/categories/ID_КАТЕГОРИИ"
```

Что сказать:

`Теперь деактивирую категорию. Здесь важно, что запись корректно переводится в неактивное состояние.`

### 3. Проверка tenants CRUD

#### Создать арендатора

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:3020/api/v1/tenants" `
  -ContentType "application/json" `
  -Body '{"phone":"+77070000999","fullName":"Тестовый арендатор","cityId":"11111111-1111-1111-1111-111111111111"}'
```

Что сказать:

`Сейчас создаю нового арендатора. Backend должен создать пользователя и карточку арендатора без внутренних ошибок.`

#### Повторно отправить тот же номер

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:3020/api/v1/tenants" `
  -ContentType "application/json" `
  -Body '{"phone":"+77070000999","fullName":"Тестовый арендатор","cityId":"11111111-1111-1111-1111-111111111111"}'
```

Что сказать:

`Теперь повторно отправляю тот же номер. Здесь мы проверяем не happy path, а корректную бизнес-ошибку. Backend не должен падать с 500.`

Ожидаемая ошибка:

```json
{"code":"TENANT_PHONE_ALREADY_EXISTS","phone":"+77070000999"}
```

## Что показать тестовыми сценариями

### 1. Flow распределения

```powershell
npm --prefix apps/api run build
node apps/api/dist/scripts/test-distribution-flow.js
```

Что сказать:

`Этот сценарий прогоняет ключевую бизнес-логику маршрутизации: sequential распределение, broadcast распределение и accept/cancel остальных назначений.`

### 2. WebSocket chat flow

```powershell
node apps/api/dist/scripts/test-chat-flow.js
```

Что сказать:

`Этот сценарий подтверждает backend chat flow: подключение по сокету, join комнаты заказа, typing, отправку и получение сообщений, а также сохранение переписки в базе.`

### 3. Admin flow для routing/categories

```powershell
node apps/api/dist/scripts/test-admin-flow.js
```

Что сказать:

`Здесь прогоняется backend-логика административной части: категории и routing rules.`

## Короткий финал

`То есть во втором этапе уже проверены три слоя: ручной web/admin сценарий, CRUD по backend API и автоматизированные backend-сценарии для маршрутизации, административного потока и backend чата.`

## Что отвечать, если спросят что еще не входит во 2 этап

`Во втором этапе фокус именно на backend-ядре и маршрутизации. Полный production-контур внешних интеграций и финальные клиентские интерфейсы относятся уже к следующим этапам.`


