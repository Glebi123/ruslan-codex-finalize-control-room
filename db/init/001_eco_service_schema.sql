CREATE TYPE user_role AS ENUM (
  'client',
  'specialist',
  'sales_manager',
  'admin',
  'quality_control'
);

CREATE TYPE category_kind AS ENUM (
  'service',
  'product'
);

CREATE TYPE source_channel AS ENUM (
  'site_whatsapp',
  'direct_call',
  'repeat_whatsapp',
  'mobile_app'
);

CREATE TYPE order_status AS ENUM (
  'new',
  'in_progress',
  'awaiting_confirmation',
  'completed',
  'canceled',
  'missed',
  'refusal'
);

CREATE TYPE assignment_type AS ENUM (
  'lead',
  'call',
  'reassignment',
  'refusal_return'
);

CREATE TYPE assignment_status AS ENUM (
  'new',
  'accepted',
  'rejected',
  'missed',
  'in_progress',
  'completed',
  'refusal'
);

CREATE TYPE author_role AS ENUM (
  'system',
  'client',
  'specialist',
  'sales_manager',
  'admin',
  'quality_control'
);

CREATE TYPE message_type AS ENUM (
  'text',
  'system',
  'image',
  'video',
  'file'
);

CREATE TYPE file_type AS ENUM (
  'image',
  'video',
  'pdf',
  'audio',
  'other'
);

CREATE TYPE call_direction AS ENUM (
  'incoming',
  'outgoing',
  'missed'
);

CREATE TYPE call_status AS ENUM (
  'ringing',
  'answered',
  'missed',
  'completed',
  'failed'
);

CREATE TYPE document_type AS ENUM (
  'completion_act',
  'warranty_card',
  'contract',
  'supplementary_agreement',
  'other'
);

CREATE TYPE bonus_operation_type AS ENUM (
  'accrual',
  'writeoff',
  'adjustment'
);

CREATE TYPE channel_type AS ENUM (
  'whatsapp',
  'call',
  'app'
);

CREATE TYPE strategy_code AS ENUM (
  'queue',
  'quota_share',
  'fastest_response',
  'rating',
  'geolocation',
  'recent_online'
);

CREATE TYPE delivery_channel AS ENUM (
  'push',
  'sms',
  'whatsapp',
  'in_app'
);

CREATE TYPE notification_status AS ENUM (
  'pending',
  'sent',
  'failed'
);

CREATE TABLE cities (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  country_code TEXT NOT NULL,
  timezone TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE users (
  id UUID PRIMARY KEY,
  role user_role NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  city_id UUID REFERENCES cities(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE client_addresses (
  id UUID PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES users(id),
  city_id UUID REFERENCES cities(id),
  address_line TEXT NOT NULL,
  street TEXT,
  house TEXT,
  apartment TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  comment TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE categories (
  id UUID PRIMARY KEY,
  parent_id UUID REFERENCES categories(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  kind category_kind NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE specialists (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id),
  description TEXT,
  rating NUMERIC(3,2) NOT NULL DEFAULT 0,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  is_on_test_period BOOLEAN NOT NULL DEFAULT FALSE,
  test_period_end_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  bonus_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE specialist_categories (
  id UUID PRIMARY KEY,
  specialist_id UUID NOT NULL REFERENCES specialists(id),
  category_id UUID NOT NULL REFERENCES categories(id),
  monthly_fee_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  lead_share_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  call_share_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  approved_at TIMESTAMPTZ,
  UNIQUE (specialist_id, category_id)
);

CREATE TABLE sales_managers (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id),
  city_id UUID REFERENCES cities(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sales_manager_categories (
  id UUID PRIMARY KEY,
  sales_manager_id UUID NOT NULL REFERENCES sales_managers(id),
  category_id UUID NOT NULL REFERENCES categories(id),
  UNIQUE (sales_manager_id, category_id)
);

CREATE TABLE orders (
  id UUID PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  client_id UUID NOT NULL REFERENCES users(id),
  current_specialist_id UUID REFERENCES specialists(id),
  category_id UUID NOT NULL REFERENCES categories(id),
  source_channel source_channel NOT NULL,
  status order_status NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  street_visible_to_specialist TEXT,
  full_address TEXT,
  preferred_visit_at TIMESTAMPTZ,
  price_type TEXT,
  price_from NUMERIC(14,2),
  price_to NUMERIC(14,2),
  fixed_price NUMERIC(14,2),
  consultation_price NUMERIC(14,2),
  is_first_order_discount_applied BOOLEAN NOT NULL DEFAULT FALSE,
  bonus_reward NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ
);

CREATE TABLE order_assignments (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  specialist_id UUID NOT NULL REFERENCES specialists(id),
  assignment_type assignment_type NOT NULL,
  status assignment_status NOT NULL DEFAULT 'new',
  priority INTEGER NOT NULL DEFAULT 0,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  respond_by_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  missed_at TIMESTAMPTZ,
  refusal_reason TEXT,
  refusal_comment TEXT
);

CREATE TABLE order_messages (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  author_user_id UUID REFERENCES users(id),
  author_role author_role NOT NULL,
  message_type message_type NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_attachments (
  id UUID PRIMARY KEY,
  order_id UUID REFERENCES orders(id),
  message_id UUID REFERENCES order_messages(id),
  uploaded_by_user_id UUID REFERENCES users(id),
  file_type file_type NOT NULL,
  storage_bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE calls (
  id UUID PRIMARY KEY,
  order_id UUID REFERENCES orders(id),
  specialist_id UUID REFERENCES specialists(id),
  client_id UUID REFERENCES users(id),
  provider TEXT NOT NULL,
  provider_call_id TEXT,
  direction call_direction NOT NULL,
  status call_status NOT NULL,
  masked_number TEXT,
  recording_url TEXT,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER
);

CREATE TABLE call_transcripts (
  id UUID PRIMARY KEY,
  call_id UUID NOT NULL UNIQUE REFERENCES calls(id),
  transcript_text TEXT NOT NULL,
  summary_text TEXT,
  extracted_address TEXT,
  extracted_task TEXT,
  extracted_notes TEXT,
  model_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_documents (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  document_type document_type NOT NULL,
  storage_bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  created_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_completion_items (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  title TEXT NOT NULL,
  price_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  warranty_days INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id),
  client_id UUID NOT NULL REFERENCES users(id),
  specialist_id UUID NOT NULL REFERENCES specialists(id),
  rating INTEGER NOT NULL,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bonus_accounts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id),
  balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bonus_operations (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  order_id UUID REFERENCES orders(id),
  amount NUMERIC(14,2) NOT NULL,
  operation_type bonus_operation_type NOT NULL,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE specialist_documents (
  id UUID PRIMARY KEY,
  specialist_id UUID NOT NULL REFERENCES specialists(id),
  document_type document_type NOT NULL,
  storage_bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  uploaded_by_manager_id UUID REFERENCES sales_managers(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE specialist_payments (
  id UUID PRIMARY KEY,
  specialist_id UUID NOT NULL REFERENCES specialists(id),
  category_id UUID NOT NULL REFERENCES categories(id),
  sales_manager_id UUID REFERENCES sales_managers(id),
  site_label TEXT,
  amount NUMERIC(14,2) NOT NULL,
  cashbox_label TEXT,
  paid_at TIMESTAMPTZ NOT NULL,
  period_start_at TIMESTAMPTZ,
  period_end_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE routing_rules (
  id UUID PRIMARY KEY,
  category_id UUID NOT NULL REFERENCES categories(id),
  channel_type channel_type NOT NULL,
  strategy_code strategy_code NOT NULL,
  priority_order INTEGER NOT NULL DEFAULT 1,
  weight INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  delivery_channel delivery_channel NOT NULL,
  status notification_status NOT NULL DEFAULT 'pending',
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_orders_client_id ON orders(client_id);
CREATE INDEX idx_orders_category_id ON orders(category_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_order_assignments_order_id ON order_assignments(order_id);
CREATE INDEX idx_order_assignments_specialist_id ON order_assignments(specialist_id);
CREATE INDEX idx_order_assignments_status ON order_assignments(status);
CREATE INDEX idx_order_messages_order_id ON order_messages(order_id);
CREATE INDEX idx_calls_order_id ON calls(order_id);
CREATE INDEX idx_specialist_categories_category_id ON specialist_categories(category_id);
CREATE INDEX idx_routing_rules_category_channel ON routing_rules(category_id, channel_type);
