-- El dinero en caja se puede contar cada inicio de mes. No se edita: una corrección es otra captura.
CREATE TABLE cash_balances (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  -- El monto es el que había al empezar este día.
  opening_date date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO cash_balances (amount, opening_date, recorded_by, created_at)
SELECT amount, opening_date, recorded_by, created_at FROM cash_opening;
DROP TABLE cash_opening;

ALTER TABLE cash_balances ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON cash_balances TO app_user;
CREATE POLICY admin_all ON cash_balances TO app_user USING (app_role() = 'admin') WITH CHECK (app_role() = 'admin');
CREATE POLICY resident_read ON cash_balances FOR SELECT TO app_user USING (app_role() = 'resident');
