-- ТЗ раздел 4.1 пункт 1: вход арендатора по телефону и паролю
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_set_at TIMESTAMPTZ;
