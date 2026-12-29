-- El login firma con la versión leída junto al hash, y el cambio propio solo se guarda
-- si nadie cambió la contraseña mientras se verificaba la actual.
DROP FUNCTION auth_lookup(text);
CREATE FUNCTION auth_lookup(p_identifier text)
RETURNS TABLE (id uuid, password_hash text, is_active boolean, password_version int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT u.id, u.password_hash, u.is_active, u.password_version FROM users u
   WHERE lower(u.email) = lower(p_identifier) OR u.phone = p_identifier LIMIT 1 $$;

DROP FUNCTION set_own_password(text);
CREATE FUNCTION set_own_password(p_hash text, p_version int) RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ UPDATE users SET password_hash = p_hash, password_version = password_version + 1
   WHERE id = app_user_id() AND is_active AND password_version = p_version RETURNING password_version $$;

REVOKE ALL ON FUNCTION auth_lookup(text), set_own_password(text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_lookup(text), set_own_password(text, int) TO app_user;
