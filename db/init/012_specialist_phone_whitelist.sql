-- ТЗ раздел 5 пункт 2: whitelist номеров для регистрации арендаторов
CREATE TABLE IF NOT EXISTS specialist_phone_whitelist (
  id UUID PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  city_id UUID REFERENCES cities(id),
  added_by_manager_id UUID NOT NULL REFERENCES sales_managers(id),
  note TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS specialist_phone_whitelist_categories (
  id UUID PRIMARY KEY,
  whitelist_id UUID NOT NULL REFERENCES specialist_phone_whitelist(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id),
  monthly_fee_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  lead_share_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  call_share_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_test_period BOOLEAN NOT NULL DEFAULT FALSE,
  test_period_end_at TIMESTAMPTZ,
  UNIQUE (whitelist_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_specialist_phone_whitelist_city_id
  ON specialist_phone_whitelist(city_id);

CREATE INDEX IF NOT EXISTS idx_specialist_phone_whitelist_added_by_manager_id
  ON specialist_phone_whitelist(added_by_manager_id);

CREATE INDEX IF NOT EXISTS idx_specialist_phone_whitelist_categories_whitelist_id
  ON specialist_phone_whitelist_categories(whitelist_id);
