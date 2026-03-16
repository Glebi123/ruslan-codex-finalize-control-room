-- ТЗ раздел 6 пункт 4: хранение логики и вопросов квалификатора в категории
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS qualifier_config JSONB NOT NULL DEFAULT '{}'::jsonb;
