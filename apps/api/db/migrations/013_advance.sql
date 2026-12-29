-- Un cargo adelantado se crea al cobrarlo; si el cobro se rechaza, se quita.
ALTER TABLE charges ADD COLUMN advance boolean NOT NULL DEFAULT false;

-- Periodos que un departamento todavía puede pagar por adelantado: máximo 12 a la vez.
CREATE FUNCTION upcoming_periods(p_house uuid, p_today date)
RETURNS TABLE (fee_id uuid, period_start date, period_end date, amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH base AS (
    SELECT f.id, f.amount, f.frequency, h.id AS house_id,
      LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date) AS today,
      GREATEST(LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date), f.starts_on, h.billed_from) AS first
    FROM fees f CROSS JOIN houses h
    WHERE f.is_active AND h.id = p_house AND h.is_active AND app_role() IN ('guard', 'admin')
    ORDER BY f.created_at LIMIT 1
  ), periods AS (
    SELECT b.*, s::date AS ps, (s + interval '6 days')::date AS pe
    FROM base b, generate_series(date_trunc('week', b.first::timestamp),
      date_trunc('week', b.first::timestamp) + interval '40 weeks', interval '7 days') s
    WHERE b.frequency = 'weekly'
    UNION ALL
    SELECT b.*, s::date, (s + interval '1 month' - interval '1 day')::date
    FROM base b, generate_series(date_trunc('month', b.first::timestamp),
      date_trunc('month', b.first::timestamp) + interval '40 months', interval '1 month') s
    WHERE b.frequency = 'monthly'
    UNION ALL
    SELECT b.*, q.ps, q.pe
    FROM base b,
      generate_series(date_trunc('month', b.first::timestamp),
        date_trunc('month', b.first::timestamp) + interval '20 months', interval '1 month') s,
      LATERAL (VALUES
        (s::date, (s + interval '14 days')::date),
        ((s + interval '15 days')::date, (s + interval '1 month' - interval '1 day')::date)
      ) AS q (ps, pe)
    WHERE b.frequency = 'biweekly' AND q.pe >= b.first
  )
  SELECT p.id, p.ps, p.pe, p.amount FROM periods p
  WHERE NOT EXISTS (SELECT 1 FROM charges c WHERE c.house_id = p.house_id AND c.fee_id = p.id AND c.period_start = p.ps)
  ORDER BY p.ps
  LIMIT (SELECT GREATEST(12 - count(*), 0) FROM charges c JOIN base b
         ON c.house_id = b.house_id AND c.fee_id = b.id AND c.period_start > b.today AND c.status <> 'cancelled')
$$;

-- Crea los cargos al monto vigente; un cambio posterior de la cuota no los toca.
CREATE FUNCTION add_advance_charges(p_house uuid, p_today date, p_count int) RETURNS SETOF uuid
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO charges (house_id, fee_id, period_start, period_end, amount, due_date, advance)
  SELECT p_house, u.fee_id, u.period_start, u.period_end, u.amount, u.period_end, true
  FROM upcoming_periods(p_house, p_today) u ORDER BY u.period_start LIMIT p_count
  RETURNING id
$$;

REVOKE ALL ON FUNCTION upcoming_periods(uuid, date), add_advance_charges(uuid, date, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION upcoming_periods(uuid, date), add_advance_charges(uuid, date, int) TO app_user;
