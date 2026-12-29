CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text,
  phone text,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'resident', 'guard')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
CREATE UNIQUE INDEX users_phone_key ON users (phone);

CREATE TABLE houses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL UNIQUE,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE house_members (
  house_id uuid NOT NULL REFERENCES houses,
  user_id uuid NOT NULL REFERENCES users,
  relationship text NOT NULL CHECK (relationship IN ('owner', 'tenant', 'family')),
  PRIMARY KEY (house_id, user_id)
);

CREATE TABLE visit_passes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id uuid NOT NULL REFERENCES houses,
  created_by uuid NOT NULL REFERENCES users,
  visitor_name text NOT NULL,
  visitor_plate text,
  kind text NOT NULL CHECK (kind IN ('temporary', 'recurring')),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  weekdays smallint[],
  daily_start time,
  daily_end time,
  code_hash text NOT NULL UNIQUE,
  code_version int NOT NULL DEFAULT 1,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until > valid_from),
  CHECK (kind = 'temporary' OR (
    weekdays IS NOT NULL AND cardinality(weekdays) > 0 AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
    AND daily_start IS NOT NULL AND daily_end IS NOT NULL AND daily_start < daily_end))
);
CREATE INDEX visit_passes_house_idx ON visit_passes (house_id, created_at DESC);

CREATE TABLE access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_id uuid REFERENCES visit_passes,
  guard_id uuid NOT NULL REFERENCES users,
  action text NOT NULL CHECK (action IN ('validate', 'entry', 'exit')),
  result text NOT NULL CHECK (result IN ('granted', 'not_yet_valid', 'expired', 'revoked', 'outside_schedule', 'unknown_code')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX access_logs_pass_idx ON access_logs (pass_id, occurred_at);

CREATE TABLE patrol_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guard_id uuid NOT NULL REFERENCES users,
  checkpoint text NOT NULL,
  notes text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  frequency text NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id uuid NOT NULL REFERENCES houses,
  fee_id uuid NOT NULL REFERENCES fees,
  period_start date NOT NULL,
  period_end date NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (house_id, fee_id, period_start),
  CHECK (period_end >= period_start)
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id uuid NOT NULL REFERENCES houses,
  submitted_by uuid NOT NULL REFERENCES users,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('cash', 'transfer')),
  receipt_path text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES users,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payment_charges (
  payment_id uuid NOT NULL REFERENCES payments,
  charge_id uuid NOT NULL REFERENCES charges,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (payment_id, charge_id)
);

CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('income', 'expense')),
  category text NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  description text,
  payment_id uuid REFERENCES payments,
  entry_date date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES users,
  title text NOT NULL,
  body text NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES users,
  question text NOT NULL,
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at > opens_at)
);

CREATE TABLE poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES polls,
  label text NOT NULL,
  position int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, poll_id)
);

CREATE TABLE votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES polls,
  option_id uuid NOT NULL,
  house_id uuid NOT NULL REFERENCES houses,
  user_id uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, house_id),
  FOREIGN KEY (option_id, poll_id) REFERENCES poll_options (id, poll_id)
);

CREATE TABLE incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reported_by uuid NOT NULL REFERENCES users,
  house_id uuid REFERENCES houses,
  category text NOT NULL,
  description text NOT NULL,
  location_text text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'resolved')),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE incident_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents,
  file_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
