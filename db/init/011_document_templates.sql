-- ТЗ раздел 5.1 пункт 4: шаблоны юридических документов
CREATE TABLE IF NOT EXISTS document_templates (
  id UUID PRIMARY KEY,
  template_name TEXT NOT NULL,
  document_type TEXT NOT NULL,
  body_html TEXT NOT NULL,
  variables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_templates_document_type
  ON document_templates(document_type);

CREATE INDEX IF NOT EXISTS idx_document_templates_is_active
  ON document_templates(is_active);
