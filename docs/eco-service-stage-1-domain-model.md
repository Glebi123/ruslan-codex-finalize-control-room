# ECO-SERVICE: этап 1 - доменная модель

## Роли

- Клиент
- Специалист
- Менеджер продаж
- Администратор
- Контроль качества

## Каналы обращения

- `site_whatsapp`
- `direct_call`
- `repeat_whatsapp`
- `mobile_app`

## Основные сущности

### Пользователь

Базовая сущность для всех ролей.

Поля:

- `id`
- `role`
- `phone`
- `email`
- `full_name`
- `avatar_url`
- `city_id`
- `is_active`
- `created_at`
- `updated_at`

### Адрес клиента

Поля:

- `id`
- `client_id`
- `city_id`
- `address_line`
- `street`
- `house`
- `apartment`
- `latitude`
- `longitude`
- `comment`
- `is_default`
- `created_at`

### Город

Поля:

- `id`
- `name`
- `country_code`
- `timezone`
- `is_active`

### Категория

Поля:

- `id`
- `parent_id`
- `name`
- `slug`
- `kind`
- `is_active`

`kind`:

- `service`
- `product`

### Специалист

Поля:

- `id`
- `user_id`
- `description`
- `rating`
- `is_approved`
- `is_on_test_period`
- `test_period_end_at`
- `last_seen_at`
- `bonus_balance`
- `created_at`
- `updated_at`

### Категория специалиста

Поля:

- `id`
- `specialist_id`
- `category_id`
- `monthly_fee_amount`
- `lead_share_percent`
- `call_share_percent`
- `is_active`
- `approved_at`

### Менеджер продаж

Поля:

- `id`
- `user_id`
- `city_id`
- `created_at`

### Привязка менеджера к категории

Поля:

- `id`
- `sales_manager_id`
- `category_id`

### Заказ

Поля:

- `id`
- `order_number`
- `client_id`
- `current_specialist_id`
- `category_id`
- `source_channel`
- `status`
- `title`
- `description`
- `street_visible_to_specialist`
- `full_address`
- `preferred_visit_at`
- `price_type`
- `price_from`
- `price_to`
- `fixed_price`
- `consultation_price`
- `is_first_order_discount_applied`
- `bonus_reward`
- `created_at`
- `updated_at`
- `completed_at`
- `cancelled_at`

`status`:

- `new`
- `in_progress`
- `awaiting_confirmation`
- `completed`
- `canceled`
- `missed`
- `refusal`
- `unfulfilled`

### Заказ-исполнитель

История маршрутизации заказа между специалистами.

Поля:

- `id`
- `order_id`
- `specialist_id`
- `assignment_type`
- `status`
- `priority`
- `assigned_at`
- `respond_by_at`
- `accepted_at`
- `rejected_at`
- `missed_at`
- `refusal_reason`
- `refusal_comment`

`assignment_type`:

- `lead`
- `call`
- `reassignment`
- `refusal_return`

### Сообщение чата

Поля:

- `id`
- `order_id`
- `author_user_id`
- `author_role`
- `message_type`
- `body`
- `created_at`

### Вложение

Поля:

- `id`
- `order_id`
- `message_id`
- `uploaded_by_user_id`
- `file_type`
- `storage_bucket`
- `storage_key`
- `original_name`
- `mime_type`
- `created_at`

### Звонок

Поля:

- `id`
- `order_id`
- `specialist_id`
- `client_id`
- `provider`
- `provider_call_id`
- `direction`
- `status`
- `masked_number`
- `recording_url`
- `started_at`
- `ended_at`
- `duration_seconds`

### Транскрипт звонка

Поля:

- `id`
- `call_id`
- `transcript_text`
- `summary_text`
- `extracted_address`
- `extracted_task`
- `extracted_notes`
- `model_name`
- `created_at`

### Документ заказа

Поля:

- `id`
- `order_id`
- `document_type`
- `storage_bucket`
- `storage_key`
- `created_by_user_id`
- `created_at`

`document_type`:

- `completion_act`
- `warranty_card`
- `contract`
- `supplementary_agreement`
- `other`

### Позиция завершения заказа

Поля:

- `id`
- `order_id`
- `title`
- `price_amount`
- `warranty_days`
- `created_at`

### Отзыв

Поля:

- `id`
- `order_id`
- `client_id`
- `specialist_id`
- `rating`
- `comment`
- `created_at`

### Бонусный счет

Поля:

- `id`
- `user_id`
- `balance`
- `updated_at`

### Операция бонусов

Поля:

- `id`
- `user_id`
- `order_id`
- `amount`
- `operation_type`
- `comment`
- `created_at`

### Документ специалиста

Поля:

- `id`
- `specialist_id`
- `document_type`
- `storage_bucket`
- `storage_key`
- `uploaded_by_manager_id`
- `created_at`

### Оплата специалиста

Поля:

- `id`
- `specialist_id`
- `category_id`
- `sales_manager_id`
- `site_label`
- `amount`
- `cashbox_label`
- `paid_at`
- `period_start_at`
- `period_end_at`
- `created_at`

### Правило распределения

Поля:

- `id`
- `category_id`
- `channel_type`
- `strategy_code`
- `priority_order`
- `weight`
- `is_active`
- `settings_json`
- `created_at`

`channel_type`:

- `whatsapp`
- `call`
- `app`

`strategy_code`:

- `queue`
- `quota_share`
- `fastest_response`
- `rating`
- `geolocation`
- `recent_online`

### Уведомление

Поля:

- `id`
- `user_id`
- `notification_type`
- `title`
- `body`
- `delivery_channel`
- `status`
- `sent_at`
- `created_at`

## Ключевые связи

- клиент имеет много адресов
- клиент имеет много заказов
- заказ принадлежит одной категории
- заказ имеет много назначений специалистам
- заказ имеет много сообщений, звонков, вложений, документов и позиций завершения
- специалист имеет много категорий, документов, оплат и назначений
- менеджер продаж управляет категориями и загрузкой документов специалиста

## Ограничения по ТЗ

- до принятия заказа специалист видит только улицу и скрытый телефон
- после принятия специалисту открывается полный адрес
- прямой номер клиента и специалиста не раскрывается на всех этапах
- если текстовая заявка не принята за 3 минуты, назначение получает статус `missed`
- если звонок не принят за 15 секунд, назначение по звонку получает статус `missed`
- если три специалиста подряд не приняли звонок, звонок должен уходить в поддержку
- если никто не принял заявку за 15 минут с момента обращения, заявка уходит в контроль качества
- если карточка, созданная после звонка, не обработана за 15 минут, назначение получает статус `missed`
- при отказе в ходе работы причина отказа обязательна
- если после отказов заявку не приняли за 24 часа, заказ получает статус `unfulfilled`

