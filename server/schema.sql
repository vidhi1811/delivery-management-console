CREATE TABLE IF NOT EXISTS riders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180)
);

CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'rider')),
  rider_id integer UNIQUE REFERENCES riders(id),
  CHECK ((role = 'rider') = (rider_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS stores (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180)
);

CREATE TABLE IF NOT EXISTS orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store_id integer NOT NULL REFERENCES stores(id),
  rider_id integer REFERENCES riders(id),
  customer_latitude double precision NOT NULL CHECK (customer_latitude BETWEEN -90 AND 90),
  customer_longitude double precision NOT NULL CHECK (customer_longitude BETWEEN -180 AND 180),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'::numeric),
  status text NOT NULL DEFAULT 'placed' CHECK (status IN (
    'placed', 'accepted', 'rider_assigned', 'picked_up', 'delivered', 'cancelled'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((rider_id IS NOT NULL) = (status IN ('rider_assigned', 'picked_up', 'delivered')))
);

CREATE INDEX IF NOT EXISTS orders_status_created_idx ON orders (status, created_at);
CREATE INDEX IF NOT EXISTS orders_rider_status_idx ON orders (rider_id, status);
