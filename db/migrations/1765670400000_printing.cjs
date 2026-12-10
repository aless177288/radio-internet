exports.up = pgm => pgm.sql(`
  CREATE TABLE media_assets (
    id uuid PRIMARY KEY,
    scope text NOT NULL,
    original_name text NOT NULL CHECK (length(original_name) BETWEEN 1 AND 255),
    storage_key text NOT NULL UNIQUE,
    mime_type text NOT NULL,
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
    visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
    uploaded_by uuid NOT NULL REFERENCES users,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX media_assets_scope ON media_assets(scope,created_at);

  CREATE TABLE printing_profile (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    contact_email text NOT NULL DEFAULT '',
    contact_phone text NOT NULL DEFAULT ''
  );
  INSERT INTO printing_profile (name) VALUES ('Impresos publicitarios');

  CREATE TABLE printing_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    description text NOT NULL DEFAULT '',
    sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    published boolean NOT NULL DEFAULT false
  );
  CREATE UNIQUE INDEX printing_category_name ON printing_categories(lower(name));
  CREATE TABLE printing_services (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id uuid REFERENCES printing_categories,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    description text NOT NULL DEFAULT '',
    image_id uuid REFERENCES media_assets,
    image_alt text NOT NULL DEFAULT '',
    sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    published boolean NOT NULL DEFAULT false,
    CHECK (image_id IS NULL OR length(image_alt) > 0)
  );
  CREATE INDEX printing_service_category ON printing_services(category_id);
  CREATE INDEX printing_service_media ON printing_services(image_id);

  CREATE TABLE portfolio_projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    description text NOT NULL DEFAULT '',
    sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    published boolean NOT NULL DEFAULT false
  );
  CREATE TABLE portfolio_images (
    project_id uuid NOT NULL REFERENCES portfolio_projects ON DELETE CASCADE,
    media_id uuid NOT NULL REFERENCES media_assets,
    sort_order smallint NOT NULL CHECK (sort_order BETWEEN 0 AND 19),
    alt text NOT NULL CHECK (length(alt) BETWEEN 1 AND 250),
    PRIMARY KEY (project_id, media_id),
    UNIQUE(project_id, sort_order)
  );
  CREATE INDEX portfolio_image_media ON portfolio_images(media_id);

  INSERT INTO printing_categories (name,sort_order) VALUES
    ('Gran formato',10), ('Publicidad',20), ('Tarjetas y papelería',30),
    ('Sublimación',40), ('Invitaciones',50);
  INSERT INTO printing_services (category_id,name,sort_order)
    SELECT id, CASE sort_order WHEN 10 THEN 'Lonas' WHEN 20 THEN 'Volantes'
      WHEN 30 THEN 'Tarjetas' ELSE name END, sort_order
    FROM printing_categories;
`)
