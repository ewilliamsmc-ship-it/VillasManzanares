-- Cada cambio de cuenta se conserva: la vigente es la más reciente. Nadie edita ni borra.
CREATE TABLE bank_account_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bank text NOT NULL,
  holder text NOT NULL,
  clabe text NOT NULL CHECK (clabe ~ '^[0-9]{18}$'),
  updated_by uuid NOT NULL REFERENCES users,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO bank_account_history (bank, holder, clabe, updated_by, updated_at)
  SELECT bank, holder, clabe, updated_by, updated_at FROM bank_account;
DROP TABLE bank_account;

ALTER TABLE bank_account_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON bank_account_history TO app_user;
CREATE POLICY admin_read ON bank_account_history FOR SELECT TO app_user USING (app_role() = 'admin');
CREATE POLICY admin_add ON bank_account_history FOR INSERT TO app_user
  WITH CHECK (app_role() = 'admin' AND updated_by = app_user_id());
CREATE POLICY resident_read ON bank_account_history FOR SELECT TO app_user USING (app_role() = 'resident');
