# План реализации голосовых сообщений в ECO-SERVICE

**Дата:** 2026-05-02  
**Задача:** Добавить функцию голосовых сообщений между специалистом и клиентом во всех чатах системы

---

## 📋 Текущее состояние

### ✅ Что уже работает:
1. **WhatsApp → Приложение (входящие голосовые)**
   - WhatsApp Controller получает audio messages (whatsapp.controller.ts:658-669)
   - Транскрибация через OpenAI Whisper API (whatsapp.service.ts:395-510)
   - Текст сохраняется в order_messages как обычное сообщение
   - Специалист видит транскрибированный текст в чате

2. **Инфраструктура хранения**
   - MinIO для файлов (уже настроен в docker-compose)
   - Таблица order_attachments для метаданных файлов
   - Enum file_type включает 'audio'

### ❌ Что НЕ работает:
1. **Приложение → WhatsApp (исходящие голосовые)**
   - Нет записи голоса в мобильном приложении
   - Нет отправки audio через WhatsApp Business API
   - Нет сохранения оригинальных аудио файлов

2. **Внутренний чат (клиент ↔ специалист в приложении)**
   - Нет UI для записи голосовых
   - Нет воспроизведения аудио
   - Нет загрузки/скачивания файлов

3. **Хранение оригинальных файлов**
   - Входящие голосовые из WhatsApp транскрибируются, но оригинал не сохраняется

---

## 🎯 Цели реализации

### Основные сценарии:

1. **Клиент (WhatsApp) → Специалист (приложение)**
   - Клиент отправляет голосовое в WhatsApp
   - Система сохраняет оригинальный аудио файл
   - Система транскрибирует голосовое (уже работает)
   - Специалист видит в чате: аудио плеер + текст транскрипции
   - Специалист может прослушать оригинал

2. **Специалист (приложение) → Клиент (WhatsApp)**
   - Специалист записывает голосовое в приложении
   - Система загружает файл в MinIO
   - Система отправляет audio через WhatsApp Business API
   - Клиент получает голосовое в WhatsApp
   - В чате приложения сохраняется запись

3. **Клиент (приложение) → Специалист (приложение)**
   - Клиент записывает голосовое в своем приложении
   - Система загружает в MinIO
   - Специалист получает уведомление и может прослушать
   - Опционально: транскрипция для поиска

4. **Оператор КЦ / Админ → Клиент**
   - Те же возможности что у специалиста
   - Доступ к прослушиванию всех голосовых в заказе

---

## 🏗️ Архитектура решения

### 1. Хранение файлов

```
MinIO Bucket: eco-service-voice-messages
├── inbound/          # Входящие из WhatsApp
│   └── {orderId}/
│       └── {messageId}.ogg
├── outbound/         # Исходящие из приложения
│   └── {orderId}/
│       └── {messageId}.{ext}
└── internal/         # Внутренние (клиент-специалист в приложении)
    └── {orderId}/
        └── {messageId}.{ext}
```

### 2. Расширение БД

**Таблица order_messages:**
```sql
-- Добавить новые поля:
ALTER TABLE order_messages 
ADD COLUMN audio_url TEXT,                    -- URL для скачивания
ADD COLUMN audio_duration_seconds INTEGER,    -- Длительность
ADD COLUMN audio_transcription TEXT,          -- Текст транскрипции
ADD COLUMN audio_mime_type TEXT;              -- audio/ogg, audio/mp4, etc.

-- Обновить enum message_type:
ALTER TYPE message_type ADD VALUE 'voice';
```

**Таблица order_attachments:**
```sql
-- Уже поддерживает audio через file_type enum
-- Использовать для связи с MinIO
```

### 3. API Endpoints

**Backend (NestJS):**

```typescript
// apps/api/src/orders/orders.controller.ts

// Загрузка голосового сообщения
POST /api/v1/orders/:orderId/messages/voice
Content-Type: multipart/form-data
Body: { audio: File, authorRole: string }
Response: { messageId, audioUrl, duration }

// Скачивание голосового
GET /api/v1/orders/:orderId/messages/:messageId/audio
Response: Stream (audio file)

// Получение списка сообщений (уже есть, расширить)
GET /api/v1/orders/:orderId/messages
Response: [...messages with audio_url, audio_transcription]
```

### 4. WhatsApp Integration

**Входящие голосовые (улучшить существующий код):**

```typescript
// apps/api/src/integrations/whatsapp/whatsapp.controller.ts
// Строка 244-278 - уже транскрибирует

// ДОБАВИТЬ: Сохранение оригинального файла
async processWebhookMessage(message: ExtractedWhatsappMessage) {
  if (message.source === "audio") {
    // 1. Скачать аудио из WhatsApp
    const audioBuffer = await this.whatsappService.downloadMediaBuffer(mediaUrl);
    
    // 2. Загрузить в MinIO
    const audioUrl = await this.minioService.uploadVoiceMessage({
      orderId,
      messageId,
      buffer: audioBuffer,
      mimeType: message.mimeType,
      direction: 'inbound'
    });
    
    // 3. Транскрибировать (уже работает)
    const transcription = await this.whatsappService.transcribeAudioMedia(...);
    
    // 4. Сохранить в order_messages
    await this.saveVoiceMessage({
      orderId,
      audioUrl,
      transcription,
      mimeType: message.mimeType,
      authorRole: 'client'
    });
  }
}
```

**Исходящие голосовые (новый функционал):**

```typescript
// apps/api/src/integrations/whatsapp/whatsapp.service.ts

async sendVoiceMessage(input: {
  phone: string;
  audioBuffer: Buffer;
  mimeType: string;
}) {
  // 1. Загрузить аудио в WhatsApp Media API
  const mediaId = await this.uploadMediaToWhatsApp(audioBuffer, mimeType);
  
  // 2. Отправить audio message
  const response = await fetch(
    this.buildGraphUrl(`/v23.0/${phoneNumberId}/messages`),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        type: "audio",
        audio: {
          id: mediaId
        }
      })
    }
  );
  
  return response;
}

private async uploadMediaToWhatsApp(
  buffer: Buffer, 
  mimeType: string
): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("file", new Blob([buffer], { type: mimeType }), "voice.ogg");
  
  const response = await fetch(
    this.buildGraphUrl(`/v23.0/${phoneNumberId}/media`),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
      body: form
    }
  );
  
  const payload = await response.json();
  return payload.id; // Media ID
}
```

### 5. Mobile App (React Native / Expo)

**UI компонент для голосовых:**

```typescript
// apps/mobile/src/voice-message-recorder.tsx

import { Audio } from 'expo-av';
import { useState } from 'react';

export function VoiceMessageRecorder({ onSend }: { onSend: (uri: string) => void }) {
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  
  async function startRecording() {
    const { status } = await Audio.requestPermissionsAsync();
    if (status !== 'granted') return;
    
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
    });
    
    const { recording } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    );
    
    setRecording(recording);
    setIsRecording(true);
  }
  
  async function stopRecording() {
    if (!recording) return;
    
    setIsRecording(false);
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    
    if (uri) {
      onSend(uri);
    }
    
    setRecording(null);
  }
  
  return (
    <View>
      {!isRecording ? (
        <Pressable onPress={startRecording}>
          <Text>🎤 Записать голосовое</Text>
        </Pressable>
      ) : (
        <Pressable onPress={stopRecording}>
          <Text>⏹️ Остановить запись</Text>
        </Pressable>
      )}
    </View>
  );
}
```

**Воспроизведение голосовых:**

```typescript
// apps/mobile/src/voice-message-player.tsx

import { Audio } from 'expo-av';
import { useState, useEffect } from 'react';

export function VoiceMessagePlayer({ 
  audioUrl, 
  duration,
  transcription 
}: { 
  audioUrl: string; 
  duration: number;
  transcription?: string;
}) {
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  
  async function playSound() {
    const { sound } = await Audio.Sound.createAsync(
      { uri: audioUrl },
      { shouldPlay: true }
    );
    
    setSound(sound);
    setIsPlaying(true);
    
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded) {
        setPosition(status.positionMillis / 1000);
        if (status.didJustFinish) {
          setIsPlaying(false);
        }
      }
    });
  }
  
  async function pauseSound() {
    if (sound) {
      await sound.pauseAsync();
      setIsPlaying(false);
    }
  }
  
  useEffect(() => {
    return sound ? () => { sound.unloadAsync(); } : undefined;
  }, [sound]);
  
  return (
    <View style={styles.voiceMessage}>
      <Pressable onPress={isPlaying ? pauseSound : playSound}>
        <Text>{isPlaying ? '⏸️' : '▶️'}</Text>
      </Pressable>
      
      <View style={styles.waveform}>
        <View style={[styles.progress, { width: `${(position / duration) * 100}%` }]} />
      </View>
      
      <Text>{formatDuration(duration)}</Text>
      
      {transcription && (
        <Text style={styles.transcription}>{transcription}</Text>
      )}
    </View>
  );
}
```

**Интеграция в MessengerThread:**

```typescript
// apps/mobile/src/messenger-thread.tsx
// Добавить в существующий компонент

type ChatMessage = {
  id: string;
  role: ChatRole;
  author: string;
  time: string;
  text?: string;              // Для текстовых
  audioUrl?: string;          // Для голосовых
  audioDuration?: number;
  audioTranscription?: string;
};

// В рендере сообщений:
{message.audioUrl ? (
  <VoiceMessagePlayer 
    audioUrl={message.audioUrl}
    duration={message.audioDuration}
    transcription={message.audioTranscription}
  />
) : (
  <Text style={styles.messageText}>{message.text}</Text>
)}

// В composer добавить кнопку записи:
<View style={styles.composer}>
  <VoiceMessageRecorder onSend={handleVoiceSend} />
  <TextInput ... />
  <Pressable onPress={onSend}>...</Pressable>
</View>
```

### 6. Web Admin (Next.js)

**Компонент для голосовых:**

```typescript
// src/components/voice-message-player.tsx

'use client';

import { useRef, useState } from 'react';

export function VoiceMessagePlayer({ 
  audioUrl, 
  duration,
  transcription 
}: { 
  audioUrl: string; 
  duration: number;
  transcription?: string;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  
  function togglePlay() {
    if (!audioRef.current) return;
    
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    
    setIsPlaying(!isPlaying);
  }
  
  return (
    <div className="voice-message">
      <audio 
        ref={audioRef}
        src={audioUrl}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setIsPlaying(false)}
      />
      
      <button onClick={togglePlay}>
        {isPlaying ? '⏸️' : '▶️'}
      </button>
      
      <div className="waveform">
        <div 
          className="progress" 
          style={{ width: `${(currentTime / duration) * 100}%` }}
        />
      </div>
      
      <span>{formatDuration(duration)}</span>
      
      {transcription && (
        <p className="transcription">{transcription}</p>
      )}
    </div>
  );
}
```

**Запись голосовых в Web Admin:**

```typescript
// src/components/voice-message-recorder.tsx

'use client';

import { useState, useRef } from 'react';

export function VoiceMessageRecorder({ onSend }: { onSend: (blob: Blob) => void }) {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  
  async function startRecording() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mediaRecorder = new MediaRecorder(stream);
    
    mediaRecorder.ondataavailable = (e) => {
      chunksRef.current.push(e.data);
    };
    
    mediaRecorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      onSend(blob);
      chunksRef.current = [];
    };
    
    mediaRecorder.start();
    mediaRecorderRef.current = mediaRecorder;
    setIsRecording(true);
  }
  
  function stopRecording() {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      setIsRecording(false);
    }
  }
  
  return (
    <div>
      {!isRecording ? (
        <button onClick={startRecording}>🎤 Записать</button>
      ) : (
        <button onClick={stopRecording}>⏹️ Остановить</button>
      )}
    </div>
  );
}
```

---

## 📝 Пошаговый план реализации

### Этап 1: Backend инфраструктура (Приоритет: КРИТИЧНО)

**1.1. Расширение БД**
- [ ] Создать миграцию для order_messages (добавить audio поля)
- [ ] Добавить 'voice' в enum message_type
- [ ] Создать индексы для быстрого поиска голосовых

**1.2. MinIO Service**
- [ ] Создать `apps/api/src/storage/minio.service.ts`
- [ ] Методы: uploadVoiceMessage, downloadVoiceMessage, deleteVoiceMessage
- [ ] Настроить bucket policies для приватного доступа

**1.3. Voice Messages Service**
- [ ] Создать `apps/api/src/orders/voice-messages.service.ts`
- [ ] Методы: saveVoiceMessage, getVoiceMessage, listVoiceMessages
- [ ] Интеграция с MinIO и БД

**1.4. API Endpoints**
- [ ] POST /api/v1/orders/:orderId/messages/voice (загрузка)
- [ ] GET /api/v1/orders/:orderId/messages/:messageId/audio (скачивание)
- [ ] Добавить audio поля в существующий GET /api/v1/orders/:orderId/messages

### Этап 2: WhatsApp Integration (Приоритет: ВЫСОКИЙ)

**2.1. Входящие голосовые (улучшить)**
- [ ] Сохранять оригинальный аудио файл в MinIO
- [ ] Связать с order_messages через audio_url
- [ ] Сохранять транскрипцию в audio_transcription

**2.2. Исходящие голосовые (новый функционал)**
- [ ] Реализовать uploadMediaToWhatsApp в whatsapp.service.ts
- [ ] Реализовать sendVoiceMessage в whatsapp.service.ts
- [ ] Добавить в message-proxy.service.ts поддержку audio

**2.3. Тестирование**
- [ ] Тест: клиент отправляет голосовое → специалист получает
- [ ] Тест: специалист отправляет голосовое → клиент получает в WhatsApp

### Этап 3: Mobile App (Приоритет: ВЫСОКИЙ)

**3.1. Запись голосовых**
- [ ] Установить expo-av: `npx expo install expo-av`
- [ ] Создать VoiceMessageRecorder компонент
- [ ] Интегрировать в messenger-thread.tsx
- [ ] Запросить permissions для микрофона

**3.2. Воспроизведение голосовых**
- [ ] Создать VoiceMessagePlayer компонент
- [ ] Добавить waveform визуализацию
- [ ] Показывать транскрипцию под плеером

**3.3. API интеграция**
- [ ] Добавить uploadVoiceMessage в api.ts
- [ ] Обновить типы ChatMessage
- [ ] Обработка загрузки/ошибок

### Этап 4: Web Admin (Приоритет: СРЕДНИЙ)

**4.1. Воспроизведение голосовых**
- [ ] Создать VoiceMessagePlayer компонент (HTML5 audio)
- [ ] Интегрировать в чат интерфейс
- [ ] Показывать транскрипцию

**4.2. Запись голосовых**
- [ ] Создать VoiceMessageRecorder компонент (MediaRecorder API)
- [ ] Добавить в composer
- [ ] Обработка permissions

### Этап 5: Тестирование и оптимизация (Приоритет: ВЫСОКИЙ)

**5.1. E2E тесты**
- [ ] Сценарий 1: WhatsApp → Mobile App
- [ ] Сценарий 2: Mobile App → WhatsApp
- [ ] Сценарий 3: Mobile App → Mobile App (внутренний чат)
- [ ] Сценарий 4: Web Admin → WhatsApp

**5.2. Производительность**
- [ ] Оптимизация размера аудио файлов
- [ ] Кэширование для быстрого воспроизведения
- [ ] Lazy loading для списков с голосовыми

**5.3. Безопасность**
- [ ] Проверка MIME types
- [ ] Ограничение размера файлов (макс 10 MB)
- [ ] Ограничение длительности (макс 5 минут)
- [ ] Signed URLs для скачивания из MinIO

---

## ⚠️ Критические моменты

### 1. Форматы аудио

**WhatsApp поддерживает:**
- audio/ogg (codec: opus) - рекомендуется
- audio/mp4 (codec: aac)
- audio/mpeg (mp3)

**Expo Audio записывает:**
- iOS: audio/mp4 (m4a)
- Android: audio/mp4 (m4a) или audio/3gpp

**Web MediaRecorder:**
- Chrome: audio/webm (opus)
- Safari: audio/mp4 (aac)

**Решение:**
- Конвертировать все в audio/ogg для WhatsApp
- Использовать FFmpeg в backend для конвертации
- Или принимать разные форматы и конвертировать на лету

### 2. Размер файлов

**Ограничения:**
- WhatsApp: макс 16 MB
- Рекомендуемая длительность: до 5 минут
- Битрейт: 32-64 kbps для голоса достаточно

**Оптимизация:**
```typescript
// Expo Audio recording options
const recordingOptions = {
  android: {
    extension: '.m4a',
    outputFormat: Audio.RECORDING_OPTION_ANDROID_OUTPUT_FORMAT_MPEG_4,
    audioEncoder: Audio.RECORDING_OPTION_ANDROID_AUDIO_ENCODER_AAC,
    sampleRate: 16000,      // 16 kHz достаточно для голоса
    numberOfChannels: 1,     // Моно
    bitRate: 32000,          // 32 kbps
  },
  ios: {
    extension: '.m4a',
    audioQuality: Audio.RECORDING_OPTION_IOS_AUDIO_QUALITY_LOW,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 32000,
  },
};
```

### 3. Транскрипция

**Текущая реализация:**
- OpenAI Whisper API (уже работает для входящих)
- Стоимость: $0.006 / минута

**Рекомендации:**
- Транскрибировать только входящие от клиентов
- Исходящие от специалистов - опционально
- Кэшировать результаты транскрипции

### 4. Безопасность и приватность

**Критично:**
- Голосовые сообщения содержат персональные данные
- Хранить в приватном bucket MinIO
- Использовать signed URLs с коротким TTL (15 минут)
- Логировать все доступы к аудио файлам
- GDPR: возможность удаления по запросу

**Реализация signed URLs:**
```typescript
// apps/api/src/storage/minio.service.ts

async getSignedUrl(objectKey: string, expirySeconds = 900): Promise<string> {
  return this.minioClient.presignedGetObject(
    'eco-service-voice-messages',
    objectKey,
    expirySeconds
  );
}
```

### 5. Offline режим

**Mobile App:**
- Записанные голосовые сохранять локально
- Отправлять при восстановлении сети
- Показывать статус отправки (pending, sent, failed)

**Реализация:**
```typescript
// apps/mobile/src/offline-queue.ts

type PendingVoiceMessage = {
  id: string;
  orderId: string;
  localUri: string;
  createdAt: Date;
  status: 'pending' | 'uploading' | 'sent' | 'failed';
};

// Сохранять в AsyncStorage
// Отправлять при появлении сети
```

---

## 📊 Оценка трудозатрат

| Этап | Задачи | Время | Приоритет |
|------|--------|-------|-----------|
| 1. Backend инфраструктура | БД, MinIO, API | 8-12 часов | КРИТИЧНО |
| 2. WhatsApp Integration | Входящие + исходящие | 6-8 часов | ВЫСОКИЙ |
| 3. Mobile App | Запись + воспроизведение | 10-14 часов | ВЫСОКИЙ |
| 4. Web Admin | Запись + воспроизведение | 6-8 часов | СРЕДНИЙ |
| 5. Тестирование | E2E, оптимизация | 8-10 часов | ВЫСОКИЙ |
| **ИТОГО** | | **38-52 часа** | |

**Рекомендуемый порядок:**
1. Этап 1 (Backend) - фундамент для всего
2. Этап 2 (WhatsApp) - критичный функционал
3. Этап 3 (Mobile) - основной use case
4. Этап 5 (Тестирование) - после каждого этапа
5. Этап 4 (Web Admin) - можно в последнюю очередь

---

## 🔒 Чеклист безопасности

- [ ] Валидация MIME types на backend
- [ ] Ограничение размера файлов (10 MB)
- [ ] Ограничение длительности (5 минут)
- [ ] Signed URLs для скачивания
- [ ] Rate limiting для upload endpoints
- [ ] Проверка прав доступа (только участники заказа)
- [ ] Логирование всех операций с аудио
- [ ] Шифрование файлов в MinIO (опционально)
- [ ] Автоматическое удаление старых файлов (retention policy)

---

## 📈 Метрики для мониторинга

После внедрения отслеживать:
- Количество голосовых сообщений в день
- Средняя длительность голосовых
- Процент успешных транскрипций
- Время загрузки/скачивания файлов
- Размер хранилища MinIO
- Ошибки при отправке в WhatsApp
- Использование голосовых по ролям (клиент, специалист, оператор)

---

## 🚀 Следующие шаги

1. **Утверждение плана** - обсудить приоритеты и сроки
2. **Создание задач** - разбить на подзадачи в трекере
3. **Настройка окружения** - установить зависимости (expo-av, minio)
4. **Начать с Этапа 1** - backend инфраструктура
5. **Итеративная разработка** - тестировать после каждого этапа

---

**Готов начать реализацию после вашего подтверждения.**
