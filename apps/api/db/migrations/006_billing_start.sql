-- Cada departamento debe desde el periodo en que se registra.
ALTER TABLE houses ADD COLUMN billed_from date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Mexico_City')::date);
UPDATE houses SET billed_from = (created_at AT TIME ZONE 'America/Mexico_City')::date;

-- Un cargo sin cuota es un adeudo anterior capturado por el administrador.
ALTER TABLE charges ALTER COLUMN fee_id DROP NOT NULL;
CREATE UNIQUE INDEX charges_previous_key ON charges (house_id, period_start) WHERE fee_id IS NULL;

-- Igual que en 005, sin cobrar periodos anteriores al registro del departamento.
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
  WHERE h.is_active AND p.period_end >= h.billed_from AND app_role() IS NOT NULL
  ON CONFLICT (house_id, fee_id, period_start) DO NOTHING
$$;
