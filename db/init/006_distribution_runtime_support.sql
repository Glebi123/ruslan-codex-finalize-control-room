-- ТЗ раздел 2.1.2 пункт 2: системная эскалация заявки в QC
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'escalated_to_qc';

-- ТЗ раздел 2.1.2 пункт 2: broadcast-назначения отменяются после первого accept
ALTER TYPE assignment_status ADD VALUE IF NOT EXISTS 'cancelled';

-- ТЗ раздел 2.1.2 пункт 2: отдельный assignment_type для логики "кто быстрее"
ALTER TYPE assignment_type ADD VALUE IF NOT EXISTS 'broadcast';

-- ТЗ раздел 2.1.2 пункт 2 и раздел 5 пункт 9:
-- assignment может быть назначен менеджеру продаж
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'order_assignments'
      AND column_name = 'specialist_id'
      AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE order_assignments
      ALTER COLUMN specialist_id DROP NOT NULL;
  END IF;
END $$;

ALTER TABLE order_assignments
  ADD COLUMN IF NOT EXISTS sales_manager_id UUID REFERENCES sales_managers(id);

CREATE INDEX IF NOT EXISTS idx_order_assignments_sales_manager_id
  ON order_assignments(sales_manager_id);

-- ТЗ раздел 2.1.2 пункт 2: геолокация специалиста для стратегии по расстоянию
ALTER TABLE specialists
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

-- ТЗ раздел 2.1.2 пункт 2: fallback на координаты центра города для MVP
ALTER TABLE cities
  ADD COLUMN IF NOT EXISTS center_latitude DECIMAL(9, 6),
  ADD COLUMN IF NOT EXISTS center_longitude DECIMAL(9, 6);

UPDATE cities
SET
  center_latitude = 43.2220,
  center_longitude = 76.8512
WHERE name = 'Алматы';

UPDATE cities
SET
  center_latitude = 51.1694,
  center_longitude = 71.4491
WHERE name = 'Астана';
