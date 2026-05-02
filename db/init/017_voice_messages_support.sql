-- Migration: Add voice messages support to order_messages table
-- Date: 2026-05-02
-- Description: Extends order_messages table with audio fields and adds 'voice' message type

-- Add 'voice' to message_type enum
ALTER TYPE message_type ADD VALUE IF NOT EXISTS 'voice';

-- Add audio-related columns to order_messages table
ALTER TABLE order_messages
ADD COLUMN IF NOT EXISTS audio_url TEXT,
ADD COLUMN IF NOT EXISTS audio_duration_seconds INTEGER,
ADD COLUMN IF NOT EXISTS audio_transcription TEXT,
ADD COLUMN IF NOT EXISTS audio_mime_type TEXT;

-- Add check constraint for audio_duration_seconds (max 5 minutes = 300 seconds)
ALTER TABLE order_messages
ADD CONSTRAINT check_audio_duration
CHECK (audio_duration_seconds IS NULL OR (audio_duration_seconds > 0 AND audio_duration_seconds <= 300));

-- Add check constraint for audio_mime_type (only allowed formats)
ALTER TABLE order_messages
ADD CONSTRAINT check_audio_mime_type
CHECK (audio_mime_type IS NULL OR audio_mime_type IN (
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/webm',
  'audio/wav',
  'audio/3gpp',
  'audio/aac'
));

-- Create index for faster queries on voice messages
CREATE INDEX IF NOT EXISTS idx_order_messages_voice
ON order_messages(order_id, created_at)
WHERE message_type = 'voice';

-- Create index for audio_url lookups
CREATE INDEX IF NOT EXISTS idx_order_messages_audio_url
ON order_messages(audio_url)
WHERE audio_url IS NOT NULL;

-- Add comment to table
COMMENT ON COLUMN order_messages.audio_url IS 'MinIO storage URL for voice message audio file';
COMMENT ON COLUMN order_messages.audio_duration_seconds IS 'Duration of voice message in seconds (max 300)';
COMMENT ON COLUMN order_messages.audio_transcription IS 'Text transcription of voice message (from Whisper API)';
COMMENT ON COLUMN order_messages.audio_mime_type IS 'MIME type of audio file (e.g., audio/ogg, audio/mp4)';
