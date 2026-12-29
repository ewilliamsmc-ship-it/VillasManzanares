ALTER TABLE fees ADD COLUMN starts_on date;
CREATE INDEX payment_charges_charge_idx ON payment_charges (charge_id);
CREATE UNIQUE INDEX ledger_entries_payment_key ON ledger_entries (payment_id);

-- El guardia necesita ver los adeudos para cobrarlos en la caseta.
CREATE POLICY guard_read ON charges FOR SELECT TO app_user USING (app_role() = 'guard');
CREATE POLICY guard_read ON payments FOR SELECT TO app_user USING (app_role() = 'guard');
CREATE POLICY guard_read ON payment_charges FOR SELECT TO app_user USING (app_role() = 'guard');
CREATE POLICY submit ON payment_charges FOR INSERT TO app_user
  WITH CHECK (EXISTS (
    SELECT 1 FROM payments p JOIN charges c ON c.house_id = p.house_id
    WHERE p.id = payment_id AND c.id = charge_id AND c.status = 'pending'
      AND p.status = 'submitted' AND p.submitted_by = app_user_id()));

-- Crea los cargos que falten hasta el periodo en curso. Es seguro repetirla.
CREATE FUNCTION generate_charges(p_today date) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH today AS (
    -- Nunca más allá de la fecha real, aunque quien llame pida otra.
    SELECT LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date) AS d
  ), periods AS (
    SELECT f.id AS fee_id, f.amount, s::date AS period_start, (s + interval '6 days')::date AS period_end
    FROM fees f, today, generate_series(date_trunc('week', f.starts_on::timestamp), today.d::timestamp, interval '7 days') s
    WHERE f.is_active AND f.frequency = 'weekly'
    UNION ALL
    SELECT f.id, f.amount, s::date, (s + interval '1 month' - interval '1 day')::date
    FROM fees f, today, generate_series(date_trunc('month', f.starts_on::timestamp), today.d::timestamp, interval '1 month') s
    WHERE f.is_active AND f.frequency = 'monthly'
    UNION ALL
    -- Quincenas: del 1 al 15 y del 16 al fin de mes.
    SELECT f.id, f.amount, q.period_start, q.period_end
    FROM fees f, today,
      generate_series(date_trunc('month', f.starts_on::timestamp), today.d::timestamp, interval '1 month') s,
      LATERAL (VALUES
        (s::date, (s + interval '14 days')::date),
        ((s + interval '15 days')::date, (s + interval '1 month' - interval '1 day')::date)
      ) AS q (period_start, period_end)
    WHERE f.is_active AND f.frequency = 'biweekly' AND q.period_start <= today.d AND q.period_end >= f.starts_on
  )
  INSERT INTO charges (house_id, fee_id, period_start, period_end, amount, due_date)
  SELECT h.id, p.fee_id, p.period_start, p.period_end, p.amount, p.period_end
  FROM periods p CROSS JOIN houses h
  WHERE h.is_active AND app_role() IS NOT NULL
  ON CONFLICT (house_id, fee_id, period_start) DO NOTHING
$$;
REVOKE ALL ON FUNCTION generate_charges(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION generate_charges(date) TO app_user;
