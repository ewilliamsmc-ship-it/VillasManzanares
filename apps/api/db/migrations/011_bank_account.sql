-- La cuenta a la que transfieren los vecinos: una sola fila.
CREATE TABLE bank_account (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  bank text NOT NULL,
  holder text NOT NULL,
  clabe text NOT NULL CHECK (clabe ~ '^[0-9]{18}$'),
  -- Cambiarla desvía los pagos: queda quién lo hizo y cuándo.
  updated_by uuid NOT NULL REFERENCES users,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bank_account ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON bank_account TO app_user;
CREATE POLICY admin_all ON bank_account TO app_user USING (app_role() = 'admin') WITH CHECK (app_role() = 'admin');
CREATE POLICY resident_read ON bank_account FOR SELECT TO app_user USING (app_role() = 'resident');
