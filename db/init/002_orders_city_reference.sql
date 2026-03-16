ALTER TABLE orders
ADD COLUMN IF NOT EXISTS city_id UUID REFERENCES cities(id);

CREATE INDEX IF NOT EXISTS idx_orders_city_id ON orders(city_id);
