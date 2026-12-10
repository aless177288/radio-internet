exports.up = pgm => pgm.sql(`
  ALTER TABLE media_assets ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}';

  CREATE TABLE cycling_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
    description text NOT NULL DEFAULT '',
    starts_at timestamptz NOT NULL,
    meeting_name text NOT NULL,
    meeting_address text NOT NULL,
    latitude double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision CHECK (longitude BETWEEN -180 AND 180),
    destination text NOT NULL DEFAULT '',
    distance_km numeric(7,2) CHECK (distance_km > 0),
    difficulty text CHECK (difficulty IN ('easy','intermediate','advanced')),
    route_url text NOT NULL DEFAULT '',
    route_id uuid REFERENCES media_assets,
    poster_id uuid REFERENCES media_assets,
    poster_alt text NOT NULL DEFAULT '',
    organizer text NOT NULL,
    contact_email text NOT NULL DEFAULT '',
    contact_phone text NOT NULL DEFAULT '',
    published boolean NOT NULL DEFAULT false,
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CHECK (contact_email <> '' OR contact_phone <> ''),
    CHECK (poster_id IS NULL OR length(poster_alt) > 0)
  );
  CREATE INDEX cycling_upcoming ON cycling_events(starts_at,id) WHERE published;
  CREATE INDEX cycling_route ON cycling_events(route_id);
  CREATE INDEX cycling_poster ON cycling_events(poster_id);

  CREATE TABLE event_gallery (
    event_id uuid NOT NULL REFERENCES cycling_events ON DELETE CASCADE,
    media_id uuid NOT NULL REFERENCES media_assets,
    sort_order smallint NOT NULL CHECK (sort_order BETWEEN 0 AND 19),
    alt text NOT NULL CHECK (length(alt) BETWEEN 1 AND 250),
    PRIMARY KEY (event_id,media_id),
    UNIQUE (event_id,sort_order)
  );
  CREATE INDEX event_gallery_media ON event_gallery(media_id);
`)
