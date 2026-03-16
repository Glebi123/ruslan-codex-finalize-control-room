# ECO-SERVICE Backend API

## Base URL

- `http://localhost:3020/api/v1`

## Health

- `GET /health`
  - Проверка доступности backend.

- `GET /config/integrations`
  - Краткая информация по включенным интеграциям.

## Auth

- `POST /auth/session`
  - Техническая выдача JWT по переданному payload.

- `POST /auth/whatsapp/request-code`
  - Запрос OTP-кода через WhatsApp.

- `POST /auth/whatsapp/verify-code`
  - Подтверждение OTP-кода и выдача `accessToken` / `refreshToken`.

- `GET /auth/me`
  - Данные пользователя из access token.

- `GET /auth/management-scope`
  - Проверка scope для `admin` и `sales_manager`.

- `GET /auth/qc-scope`
  - Проверка scope для `quality_control`.

## Categories

- `GET /categories`
- `GET /categories/:categoryId`
- `POST /categories`
- `PATCH /categories/:categoryId`
- `DELETE /categories/:categoryId`

## Tenants

- `GET /tenants`
- `GET /tenants/:tenantId`
- `POST /tenants`
- `PATCH /tenants/:tenantId`
- `DELETE /tenants/:tenantId`

## Orders

- `POST /orders/intake-preview`
  - Preview скрытия адреса и контакта.

- `POST /orders`
  - Создание заказа.
  - После создания автоматически запускается распределение.

- `PATCH /orders/:orderId`
  - Обновление описания, адреса, времени и цены заказа.

- `POST /orders/:orderId/cancel`
  - Отмена заказа.

- `GET /orders`
  - Список заказов с фильтрами:
    - `clientId`
    - `specialistId`
    - `categoryId`
    - `status`
    - `sourceChannel`

- `GET /orders/:orderId`
  - Детали заказа.

### Assignments

- `GET /orders/:orderId/assignments`
- `POST /orders/:orderId/assignments`
- `POST /orders/:orderId/assignments/:assignmentId/accept`
- `POST /orders/:orderId/assignments/:assignmentId/reject`
- `POST /orders/:orderId/assignments/:assignmentId/missed`
- `POST /orders/:orderId/assignments/:assignmentId/start`
- `POST /orders/:orderId/assignments/:assignmentId/refusal`
- `POST /orders/:orderId/assignments/:assignmentId/complete`

### Chat / files / calls / review

- `GET /orders/:orderId/messages`
- `POST /orders/:orderId/messages`
- `GET /orders/:orderId/attachments`
- `POST /orders/:orderId/attachments`
- `GET /orders/:orderId/attachments/:attachmentId/download`
- `GET /orders/:orderId/calls`
- `GET /orders/:orderId/review`
- `POST /orders/:orderId/review`
- `GET /orders/:orderId/documents`
- `GET /orders/:orderId/documents/:documentId/download`

## Routing

- `POST /routing/evaluate`
  - Оценка кандидатов и SLA-политики распределения.

## Profile

- `GET /profile/client/me`
- `GET /profile/specialist/me`
- `GET /profile/sales-manager/me`

## Admin

- `GET /admin/routing-rules`
- `PATCH /admin/routing-rules/:ruleId`
- `GET /admin/franchisees`
- `PATCH /admin/franchisees/:franchiseeId`

## Management

- `GET /management/specialists`
- `GET /management/specialists/:specialistId`
- `PATCH /management/specialists/:specialistId/approval`
- `GET /management/specialists/:specialistId/documents`
- `POST /management/specialists/:specialistId/documents`
- `POST /management/specialists/:specialistId/documents/upload`
- `GET /management/specialists/:specialistId/documents/:documentId/download`
- `GET /management/specialists/:specialistId/payments`
- `POST /management/specialists/:specialistId/payments`
- `GET /management/quality-control/orders`
- `POST /management/quality-control/orders/:orderId/return-to-queue`
- `POST /management/quality-control/orders/:orderId/cancel`
- `POST /management/quality-control/orders/:orderId/reassign`

## Notifications

- `GET /notifications`
- `POST /notifications`
- `POST /notifications/:notificationId/send`

## Jobs

- `POST /jobs/process-due`
- `POST /jobs/specialists/:specialistId/payment-reminder`
- `POST /jobs/specialists/:specialistId/test-period-reminder`

## Analytics / Audit

- `GET /analytics/overview`
- `GET /audit-logs`

## Documents

- `POST /generate-order-documents`

## Integrations

### WhatsApp

- `GET /integrations/whatsapp/webhook`
- `POST /integrations/whatsapp/webhook`
- `POST /integrations/whatsapp/message-preview`
- `POST /integrations/whatsapp/send-message`

### Telephony

- `POST /integrations/telephony/escalation-preview`
- `POST /integrations/telephony/masked-call-preview`
- `POST /integrations/telephony/create-order-from-call`
  - Принимает входной звонок, прогоняет транскрипт через AI, создает заказ и сохраняет запись звонка.

### AI

- `POST /integrations/ai/summarize-transcript`

## WebSocket chat

Transport:

- `socket.io`

Authentication:

- bearer token в `handshake.auth.token`
- либо `Authorization: Bearer ...` в headers

Events:

- `chat:join`
  - payload: `{ orderId: string }`
  - подписывает сокет на комнату заказа.

- `message:send`
  - payload: `{ orderId: string, body: string, messageType?: "text" | "file" | "image" | "video" }`
  - сохраняет сообщение через существующий `OrdersService`.

- `message:received`
  - сервер отправляет новое сообщение всем участникам комнаты заказа.

- `typing`
  - payload: `{ orderId: string, isTyping: boolean }`
  - ретранслируется всем участникам комнаты заказа.

## Test scripts

- `node apps/api/dist/scripts/test-distribution-flow.js`
  - Проверка sequential/broadcast распределения.

- `node apps/api/dist/scripts/test-chat-flow.js`
  - Проверка WebSocket chat flow end-to-end.

- `node apps/api/dist/scripts/test-admin-flow.js`
  - Проверка category/routing admin flow.

- `node apps/api/dist/scripts/test-telephony-flow.js`
  - Проверка backend flow звонка: транскрибация -> заявка -> запись звонка -> follow-up.

