-- Cuota extraordinaria: un cargo único a todos los departamentos activos al crearla.
CREATE TABLE extra_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  due_date date NOT NULL,
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES users
);
-- Un doble toque o un reintento no la cobra dos veces.
CREATE UNIQUE INDEX extra_fees_key ON extra_fees (lower(name), due_date) WHERE cancelled_at IS NULL;
ALTER TABLE extra_fees ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON extra_fees TO app_user;
CREATE POLICY admin_all ON extra_fees TO app_user USING (app_role() = 'admin') WITH CHECK (app_role() = 'admin');
CREATE POLICY read ON extra_fees FOR SELECT TO app_user USING (app_role() IN ('resident', 'guard'));

ALTER TABLE charges ADD COLUMN extra_id uuid REFERENCES extra_fees;
ALTER TABLE charges ADD CONSTRAINT charges_one_origin CHECK (fee_id IS NULL OR extra_id IS NULL);
DROP INDEX charges_previous_key;
CREATE UNIQUE INDEX charges_previous_key ON charges (house_id, period_start) WHERE fee_id IS NULL AND extra_id IS NULL;
CREATE UNIQUE INDEX charges_extra_key ON charges (house_id, extra_id) WHERE extra_id IS NOT NULL;

-- Un pago puede juntar varios conceptos: un ingreso por cada uno.
DROP INDEX ledger_entries_payment_key;
CREATE UNIQUE INDEX ledger_entries_payment_key ON ledger_entries (payment_id, category);
