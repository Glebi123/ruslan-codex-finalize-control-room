CREATE TABLE auth_otp_codes (
  id UUID PRIMARY KEY,
  phone TEXT NOT NULL,
  role user_role NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auth_otp_codes_phone_role_created_at
  ON auth_otp_codes(phone, role, created_at DESC);
