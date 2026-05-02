# Инструкция по установке зависимостей для голосовых сообщений

## Mobile App (Expo)

### 1. Установить expo-av

```bash
cd apps/mobile
npx expo install expo-av
```

### 2. Настроить permissions в app.json

Добавить в `app.json`:

```json
{
  "expo": {
    "plugins": [
      [
        "expo-av",
        {
          "microphonePermission": "Разрешите $(PRODUCT_NAME) использовать микрофон для записи голосовых сообщений."
        }
      ]
    ]
  }
}
```

## Backend (NestJS)

### 1. Установить @nestjs/platform-express (если еще не установлен)

```bash
cd apps/api
npm install @nestjs/platform-express multer
npm install -D @types/multer
```

### 2. Применить миграцию БД

```bash
# На VPS или локально
psql -U postgres -d eco_service -f db/init/017_voice_messages_support.sql
```

### 3. Создать MinIO bucket

```bash
# Через MinIO Console или CLI
mc mb minio/eco-service-voice-messages
mc anonymous set none minio/eco-service-voice-messages
```

## Проверка установки

### Backend:
```bash
cd apps/api
npm run typecheck
npm run build
```

### Mobile:
```bash
cd apps/mobile
npm run typecheck
npx expo start
```

## Тестирование

1. Запустить мобильное приложение
2. Открыть чат заказа
3. Нажать кнопку 🎤 для записи голосового
4. Записать сообщение и отправить
5. Проверить, что голосовое отображается с плеером
6. Проверить, что можно воспроизвести

## Troubleshooting

### Ошибка "Audio permissions not granted"
- iOS: Проверить Info.plist, добавить NSMicrophoneUsageDescription
- Android: Проверить AndroidManifest.xml, добавить RECORD_AUDIO permission

### Ошибка "MinIO bucket not found"
- Создать bucket вручную через MinIO Console
- Проверить переменные окружения MINIO_ENDPOINT, MINIO_USER, MINIO_PASSWORD

### Ошибка "WhatsApp media upload failed"
- Проверить WHATSAPP_API_TOKEN
- Проверить размер файла (макс 16 MB для WhatsApp)
- Проверить формат аудио (должен быть audio/ogg, audio/mp4, или audio/mpeg)
