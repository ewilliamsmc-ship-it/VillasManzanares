-- Una fecha de inicio futura no debe cobrar el periodo en curso.
CREATE OR REPLACE FUNCTION generate_charges(p_today date) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH today AS (
    -- Nunca más allá de la fecha real, aunque quien llame pida otra.
    SELECT LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date) AS d
  ), started AS (
    SELECT f.*, today.d FROM fees f, today WHERE f.is_active AND f.starts_on <= today.d
  ), periods AS (
    SELECT f.id AS fee_id, f.amount, s::date AS period_start, (s + interval '6 days')::date AS period_end
    FROM started f, generate_series(date_trunc('week', f.starts_on::timestamp), f.d::timestamp, interval '7 days') s
    WHERE f.frequency = 'weekly'
    UNION ALL
    SELECT f.id, f.amount, s::date, (s + interval '1 month' - interval '1 day')::date
    FROM started f, generate_series(date_trunc('month', f.starts_on::timestamp), f.d::timestamp, interval '1 month') s
    WHERE f.frequency = 'monthly'
    UNION ALL
    -- Quincenas: del 1 al 15 y del 16 al fin de mes.
    SELECT f.id, f.amount, q.period_start, q.period_end
    FROM started f,
      generate_series(date_trunc('month', f.starts_on::timestamp), f.d::timestamp, interval '1 month') s,
      LATERAL (VALUES
        (s::date, (s + interval '14 days')::date),
        ((s + interval '15 days')::date, (s + interval '1 month' - interval '1 day')::date)
      ) AS q (period_start, period_end)
    WHERE f.frequency = 'biweekly' AND q.period_start <= f.d AND q.period_end >= f.starts_on
  )
  INSERT INTO charges (house_id, fee_id, period_start, period_end, amount, due_date)
  SELECT h.id, p.fee_id, p.period_start, p.period_end, p.amount, p.period_end
  FROM periods p CROSS JOIN houses h
  WHERE h.is_active AND app_role() IS NOT NULL
  ON CONFLICT (house_id, fee_id, period_start) DO NOTHING
$$;

-- El efectivo solo lo registra el guardia, y cada renglón vale lo que vale su cargo.
DROP POLICY submit ON payments;
CREATE POLICY submit ON payments FOR INSERT TO app_user
  WITH CHECK (submitted_by = app_user_id() AND status = 'submitted' AND reviewed_by IS NULL
    AND (app_role() = 'guard' OR (method = 'transfer' AND house_id IN (SELECT app_house_ids()))));
DROP POLICY submit ON payment_charges;
CREATE POLICY submit ON payment_charges FOR INSERT TO app_user
  WITH CHECK (app_role() = 'guard' AND EXISTS (
    SELECT 1 FROM payments p JOIN charges c ON c.house_id = p.house_id
    WHERE p.id = payment_charges.payment_id AND c.id = payment_charges.charge_id AND c.status = 'pending'
      AND c.amount = payment_charges.amount AND p.status = 'submitted' AND p.submitted_by = app_user_id()));
