-- Un reintento del mismo cobro no lo registra dos veces.
ALTER TABLE payments ADD COLUMN request_id uuid UNIQUE;

-- Calendario único de periodos: los que tocan el rango pedido.
CREATE FUNCTION fee_periods(p_frequency text, p_from date, p_until date)
RETURNS TABLE (period_start date, period_end date)
LANGUAGE sql IMMUTABLE AS $$
  SELECT q.ps, q.pe
  FROM (
    SELECT s::date AS ps, (s + interval '6 days')::date AS pe
    FROM generate_series(date_trunc('week', p_from::timestamp), p_until::timestamp, interval '7 days') s
    WHERE p_frequency = 'weekly'
    UNION ALL
    SELECT s::date, (s + interval '1 month' - interval '1 day')::date
    FROM generate_series(date_trunc('month', p_from::timestamp), p_until::timestamp, interval '1 month') s
    WHERE p_frequency = 'monthly'
    UNION ALL
    -- Quincenas: del 1 al 15 y del 16 al fin de mes.
    SELECT half.ps, half.pe
    FROM generate_series(date_trunc('month', p_from::timestamp), p_until::timestamp, interval '1 month') s,
      LATERAL (VALUES
        (s::date, (s + interval '14 days')::date),
        ((s + interval '15 days')::date, (s + interval '1 month' - interval '1 day')::date)
      ) AS half (ps, pe)
    WHERE p_frequency = 'biweekly'
  ) q
  WHERE q.ps <= p_until AND q.pe >= p_from
$$;
REVOKE ALL ON FUNCTION fee_periods(text, date, date) FROM PUBLIC;

CREATE OR REPLACE FUNCTION generate_charges(p_today date) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH today AS (
    -- Nunca más allá de la fecha real, aunque quien llame pida otra.
    SELECT LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date) AS d
  )
  INSERT INTO charges (house_id, fee_id, period_start, period_end, amount, due_date)
  SELECT h.id, f.id, p.period_start, p.period_end, f.amount, p.period_end
  FROM today
    JOIN fees f ON f.is_active AND f.starts_on <= today.d
    CROSS JOIN LATERAL fee_periods(f.frequency, f.starts_on, today.d) p
    CROSS JOIN houses h
  WHERE h.is_active AND p.period_end >= h.billed_from AND app_role() IS NOT NULL
  ON CONFLICT (house_id, fee_id, period_start) DO NOTHING
$$;

CREATE OR REPLACE FUNCTION upcoming_periods(p_house uuid, p_today date)
RETURNS TABLE (fee_id uuid, period_start date, period_end date, amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH base AS (
    SELECT f.id, f.amount, f.frequency, h.id AS house_id,
      LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date) AS today,
      GREATEST(LEAST(p_today, (now() AT TIME ZONE 'America/Mexico_City')::date), f.starts_on, h.billed_from) AS first
    FROM fees f CROSS JOIN houses h
    WHERE f.is_active AND h.id = p_house AND h.is_active AND app_role() IN ('guard', 'admin')
    ORDER BY f.created_at LIMIT 1
  )
  SELECT b.id, p.period_start, p.period_end, b.amount
  FROM base b CROSS JOIN LATERAL fee_periods(b.frequency, b.first, (b.first + interval '20 months')::date) p
  WHERE NOT EXISTS (
    SELECT 1 FROM charges c WHERE c.house_id = b.house_id AND c.fee_id = b.id AND c.period_start = p.period_start)
  ORDER BY p.period_start
  LIMIT (SELECT GREATEST(12 - count(*), 0) FROM charges c JOIN base b
         ON c.house_id = b.house_id AND c.fee_id = b.id AND c.period_start > b.today AND c.status <> 'cancelled')
$$;
