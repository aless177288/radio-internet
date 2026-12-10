exports.up = pgm => pgm.sql(`
  CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
    password_hash text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    name text NOT NULL
  );
  CREATE TABLE permissions (code text PRIMARY KEY);
  CREATE TABLE role_permissions (
    role_id uuid NOT NULL REFERENCES roles ON DELETE CASCADE,
    permission_code text NOT NULL REFERENCES permissions,
    PRIMARY KEY (role_id, permission_code)
  );
  CREATE TABLE user_roles (
    user_id uuid NOT NULL REFERENCES users,
    role_id uuid NOT NULL REFERENCES roles,
    PRIMARY KEY (user_id, role_id)
  );
  CREATE INDEX user_roles_role ON user_roles (role_id);
  CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users,
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX sessions_user ON sessions (user_id);
  CREATE INDEX sessions_expires ON sessions (expires_at);
  CREATE TABLE password_reset_tokens (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL UNIQUE REFERENCES users,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE user_two_factor (
    user_id uuid PRIMARY KEY REFERENCES users,
    secret text,
    pending_secret text,
    pending_until timestamptz,
    last_step bigint
  );
  CREATE TABLE user_recovery_codes (
    user_id uuid NOT NULL REFERENCES users,
    code_hash text NOT NULL,
    PRIMARY KEY (user_id, code_hash)
  );
  CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid REFERENCES users,
    action text NOT NULL,
    target_id uuid,
    details jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX audit_logs_target ON audit_logs (target_id, created_at);
  CREATE TABLE auth_rate_limits (
    key text PRIMARY KEY,
    attempts integer NOT NULL,
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX auth_rate_limits_expires ON auth_rate_limits (expires_at);

  INSERT INTO roles (code, name) VALUES
    ('superadmin','Superadministrador'), ('admin','Administrador'),
    ('radio','Responsable de radio'), ('printing','Responsable de impresos'),
    ('cycling','Organizador de ciclismo');

  INSERT INTO permissions (code) VALUES
    ('users.read'), ('users.manage'), ('roles.manage'), ('settings.manage'), ('audit.read'),
    ('radio.manage'), ('radio.metrics.read'), ('radio.publish'),
    ('printing.manage'), ('printing.publish'), ('cycling.manage'), ('cycling.publish');

  INSERT INTO role_permissions (role_id, permission_code)
    SELECT roles.id, permissions.code FROM roles CROSS JOIN permissions
    WHERE (roles.code = 'admin' AND permissions.code = 'users.read')
       OR (roles.code = 'radio' AND permissions.code LIKE 'radio.%')
       OR (roles.code = 'printing' AND permissions.code LIKE 'printing.%')
       OR (roles.code = 'cycling' AND permissions.code LIKE 'cycling.%');
`)
