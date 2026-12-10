exports.up = pgm => pgm.sql(`
  CREATE TABLE app_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    description text NOT NULL CHECK (length(description) <= 500),
    contact_email text NOT NULL CHECK (length(contact_email) <= 254),
    timezone text NOT NULL CHECK (length(timezone) BETWEEN 1 AND 80)
  );
  INSERT INTO app_settings (name, description, contact_email, timezone)
  VALUES ('SitreRadio', '', '', 'America/Monterrey');
`)
