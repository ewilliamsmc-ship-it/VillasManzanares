-- Saldo inicial de caja: una sola fila que no se modifica.
CREATE TABLE cash_opening (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  -- El monto es el que había al empezar este día.
  opening_date date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cash_opening ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON cash_opening TO app_user;
CREATE POLICY admin_all ON cash_opening TO app_user USING (app_role() = 'admin') WITH CHECK (app_role() = 'admin');
CREATE POLICY resident_read ON cash_opening FOR SELECT TO app_user USING (app_role() = 'resident');

-- Los movimientos no se borran: un egreso se cancela y queda a la vista.
ALTER TABLE ledger_entries
  ADD COLUMN receipt_path text,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancelled_by uuid REFERENCES users,
  ADD COLUMN cancel_reason text;
REVOKE DELETE ON ledger_entries FROM app_user;
