DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
GRANT app_user TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO app_user;

-- Identidad de la petición. Las funciones SECURITY DEFINER evitan recursión entre políticas.
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

CREATE FUNCTION app_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT role FROM users WHERE id = app_user_id() AND is_active $$;

CREATE FUNCTION app_house_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT m.house_id FROM house_members m JOIN users u ON u.id = m.user_id
   WHERE m.user_id = app_user_id() AND u.is_active AND u.role = 'resident' $$;

-- Un pase deja de servir si la casa o quien lo creó ya no están activos.
CREATE FUNCTION pass_enabled(p_house uuid, p_creator uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (
     SELECT 1 FROM houses h JOIN users u ON u.id = p_creator
     WHERE h.id = p_house AND h.is_active AND u.is_active
       AND (u.role = 'admin' OR EXISTS (SELECT 1 FROM house_members m WHERE m.house_id = h.id AND m.user_id = u.id))) $$;

CREATE FUNCTION auth_lookup(p_identifier text)
RETURNS TABLE (id uuid, password_hash text, is_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT u.id, u.password_hash, u.is_active FROM users u
   WHERE lower(u.email) = lower(p_identifier) OR u.phone = p_identifier LIMIT 1 $$;

REVOKE ALL ON FUNCTION auth_lookup(text), app_role(), app_house_ids(), pass_enabled(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_lookup(text), app_role(), app_house_ids(), pass_enabled(uuid, uuid) TO app_user;

-- Privilegios. password_hash no es legible y los pases solo admiten revocación.
GRANT SELECT (id, full_name, email, phone, role, is_active, created_at) ON users TO app_user;
GRANT INSERT, UPDATE ON users TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON houses, house_members, fees, charges, payment_charges,
  ledger_entries, announcements, polls, poll_options, incidents, incident_photos TO app_user;
GRANT SELECT, INSERT, UPDATE ON payments TO app_user;
GRANT SELECT, INSERT ON visit_passes, access_logs, patrol_logs, votes TO app_user;
GRANT UPDATE (revoked_at, revoked_by) ON visit_passes TO app_user;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','houses','house_members','visit_passes','access_logs','patrol_logs',
    'fees','charges','payments','payment_charges','ledger_entries','announcements','polls','poll_options',
    'votes','incidents','incident_photos'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['users','houses','house_members','fees','charges','payments','payment_charges',
    'ledger_entries','announcements','polls','poll_options','incidents','incident_photos'] LOOP
    EXECUTE format('CREATE POLICY admin_all ON %I TO app_user USING (app_role() = ''admin'') WITH CHECK (app_role() = ''admin'')', t);
  END LOOP;
END $$;

CREATE POLICY self_read ON users FOR SELECT TO app_user USING (id = app_user_id());
CREATE POLICY read ON houses FOR SELECT TO app_user
  USING (app_role() = 'guard' OR id IN (SELECT app_house_ids()));
CREATE POLICY read ON house_members FOR SELECT TO app_user
  USING (app_role() = 'guard' OR house_id IN (SELECT app_house_ids()));

CREATE POLICY read ON visit_passes FOR SELECT TO app_user
  USING (app_role() IN ('admin', 'guard') OR house_id IN (SELECT app_house_ids()));
CREATE POLICY create_own ON visit_passes FOR INSERT TO app_user
  WITH CHECK (created_by = app_user_id() AND (app_role() = 'admin' OR house_id IN (SELECT app_house_ids())));
CREATE POLICY revoke_own ON visit_passes FOR UPDATE TO app_user
  USING (revoked_at IS NULL AND (app_role() = 'admin' OR house_id IN (SELECT app_house_ids())))
  WITH CHECK (revoked_at IS NOT NULL AND revoked_by = app_user_id());

CREATE POLICY read ON access_logs FOR SELECT TO app_user
  USING (app_role() IN ('admin', 'guard')
    OR pass_id IN (SELECT id FROM visit_passes WHERE house_id IN (SELECT app_house_ids())));
CREATE POLICY guard_insert ON access_logs FOR INSERT TO app_user
  WITH CHECK (app_role() = 'guard' AND guard_id = app_user_id());

CREATE POLICY read ON patrol_logs FOR SELECT TO app_user USING (app_role() IN ('admin', 'guard'));
CREATE POLICY guard_insert ON patrol_logs FOR INSERT TO app_user
  WITH CHECK (app_role() = 'guard' AND guard_id = app_user_id());

CREATE POLICY read ON fees FOR SELECT TO app_user USING (app_role() IS NOT NULL);
CREATE POLICY resident_read ON charges FOR SELECT TO app_user USING (house_id IN (SELECT app_house_ids()));
CREATE POLICY resident_read ON payments FOR SELECT TO app_user USING (house_id IN (SELECT app_house_ids()));
CREATE POLICY submit ON payments FOR INSERT TO app_user
  WITH CHECK (submitted_by = app_user_id() AND status = 'submitted' AND reviewed_by IS NULL
    AND (app_role() = 'guard' OR house_id IN (SELECT app_house_ids())));
CREATE POLICY resident_read ON payment_charges FOR SELECT TO app_user
  USING (payment_id IN (SELECT id FROM payments WHERE house_id IN (SELECT app_house_ids())));
CREATE POLICY resident_read ON ledger_entries FOR SELECT TO app_user USING (app_role() = 'resident');

CREATE POLICY read ON announcements FOR SELECT TO app_user USING (app_role() IN ('resident', 'guard'));
CREATE POLICY read ON polls FOR SELECT TO app_user USING (app_role() = 'resident');
CREATE POLICY read ON poll_options FOR SELECT TO app_user USING (app_role() = 'resident');
CREATE POLICY read ON votes FOR SELECT TO app_user
  USING (app_role() = 'admin' OR house_id IN (SELECT app_house_ids()));
CREATE POLICY cast_vote ON votes FOR INSERT TO app_user
  WITH CHECK (user_id = app_user_id() AND house_id IN (SELECT app_house_ids())
    AND EXISTS (SELECT 1 FROM polls p WHERE p.id = poll_id AND now() >= p.opens_at AND now() < p.closes_at));

CREATE POLICY read ON incidents FOR SELECT TO app_user
  USING (app_role() = 'guard' OR reported_by = app_user_id() OR house_id IN (SELECT app_house_ids()));
CREATE POLICY report ON incidents FOR INSERT TO app_user
  WITH CHECK (reported_by = app_user_id() AND status = 'pending'
    AND (app_role() = 'guard' OR (app_role() = 'resident' AND (house_id IS NULL OR house_id IN (SELECT app_house_ids())))));
CREATE POLICY read ON incident_photos FOR SELECT TO app_user
  USING (incident_id IN (SELECT id FROM incidents));
CREATE POLICY attach ON incident_photos FOR INSERT TO app_user
  WITH CHECK (incident_id IN (SELECT id FROM incidents WHERE reported_by = app_user_id()));
