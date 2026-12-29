-- Cambiar la versión cierra las sesiones abiertas con la contraseña anterior.
ALTER TABLE users ADD COLUMN password_version int NOT NULL DEFAULT 1;
GRANT SELECT (password_version) ON users TO app_user;

-- password_hash no es legible para app_user: cada quien solo alcanza el suyo.
CREATE FUNCTION own_password_hash() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT password_hash FROM users WHERE id = app_user_id() AND is_active $$;

CREATE FUNCTION set_own_password(p_hash text) RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ UPDATE users SET password_hash = p_hash, password_version = password_version + 1
   WHERE id = app_user_id() AND is_active RETURNING password_version $$;

REVOKE ALL ON FUNCTION own_password_hash(), set_own_password(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION own_password_hash(), set_own_password(text) TO app_user;
