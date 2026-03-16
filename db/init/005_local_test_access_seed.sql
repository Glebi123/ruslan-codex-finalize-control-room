INSERT INTO cities (id, name, country_code, timezone, is_active)
SELECT
  '11111111-1111-1111-1111-111111111111'::uuid,
  'Алматы',
  'KZ',
  'Asia/Almaty',
  TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM cities
  WHERE id = '11111111-1111-1111-1111-111111111111'::uuid
);

INSERT INTO categories (id, parent_id, name, slug, kind, is_active)
SELECT
  '22222222-2222-2222-2222-222222222221'::uuid,
  NULL,
  'Клининг',
  'cleaning',
  'service'::category_kind,
  TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM categories
  WHERE id = '22222222-2222-2222-2222-222222222221'::uuid
);

INSERT INTO categories (id, parent_id, name, slug, kind, is_active)
SELECT
  '22222222-2222-2222-2222-222222222222'::uuid,
  NULL,
  'Электрика',
  'electric',
  'service'::category_kind,
  TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM categories
  WHERE id = '22222222-2222-2222-2222-222222222222'::uuid
);

INSERT INTO users (
  id,
  role,
  phone,
  email,
  full_name,
  avatar_url,
  city_id,
  is_active
)
SELECT
  '33333333-3333-3333-3333-333333333331'::uuid,
  'specialist'::user_role,
  '+77070000001',
  'specialist@eco-service.local',
  'Тестовый специалист',
  NULL,
  '11111111-1111-1111-1111-111111111111'::uuid,
  TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM users
  WHERE phone = '+77070000001'
    AND role = 'specialist'::user_role
);

INSERT INTO specialists (
  id,
  user_id,
  description,
  rating,
  is_approved,
  is_on_test_period,
  test_period_end_at,
  last_seen_at,
  bonus_balance
)
SELECT
  '44444444-4444-4444-4444-444444444441'::uuid,
  '33333333-3333-3333-3333-333333333331'::uuid,
  'Локальный тестовый специалист для проверки кабинета и заявок.',
  4.90,
  TRUE,
  FALSE,
  NULL,
  NOW(),
  0
WHERE NOT EXISTS (
  SELECT 1
  FROM specialists
  WHERE user_id = '33333333-3333-3333-3333-333333333331'::uuid
);

INSERT INTO specialist_categories (
  id,
  specialist_id,
  category_id,
  monthly_fee_amount,
  lead_share_percent,
  call_share_percent,
  is_active,
  approved_at
)
SELECT
  '55555555-5555-5555-5555-555555555551'::uuid,
  '44444444-4444-4444-4444-444444444441'::uuid,
  '22222222-2222-2222-2222-222222222221'::uuid,
  0,
  100,
  100,
  TRUE,
  NOW()
WHERE NOT EXISTS (
  SELECT 1
  FROM specialist_categories
  WHERE specialist_id = '44444444-4444-4444-4444-444444444441'::uuid
    AND category_id = '22222222-2222-2222-2222-222222222221'::uuid
);

INSERT INTO users (
  id,
  role,
  phone,
  email,
  full_name,
  avatar_url,
  city_id,
  is_active
)
SELECT
  '33333333-3333-3333-3333-333333333332'::uuid,
  'sales_manager'::user_role,
  '+77070000002',
  'sales-manager@eco-service.local',
  'Тестовый менеджер продаж',
  NULL,
  '11111111-1111-1111-1111-111111111111'::uuid,
  TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM users
  WHERE phone = '+77070000002'
    AND role = 'sales_manager'::user_role
);

INSERT INTO sales_managers (
  id,
  user_id,
  city_id
)
SELECT
  '66666666-6666-6666-6666-666666666661'::uuid,
  '33333333-3333-3333-3333-333333333332'::uuid,
  '11111111-1111-1111-1111-111111111111'::uuid
WHERE NOT EXISTS (
  SELECT 1
  FROM sales_managers
  WHERE user_id = '33333333-3333-3333-3333-333333333332'::uuid
);

INSERT INTO sales_manager_categories (id, sales_manager_id, category_id)
SELECT
  '77777777-7777-7777-7777-777777777771'::uuid,
  '66666666-6666-6666-6666-666666666661'::uuid,
  '22222222-2222-2222-2222-222222222221'::uuid
WHERE NOT EXISTS (
  SELECT 1
  FROM sales_manager_categories
  WHERE sales_manager_id = '66666666-6666-6666-6666-666666666661'::uuid
    AND category_id = '22222222-2222-2222-2222-222222222221'::uuid
);
