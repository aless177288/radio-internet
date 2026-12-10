exports.up = pgm => pgm.sql(`
  CREATE TABLE radio_stations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton boolean UNIQUE NOT NULL DEFAULT true CHECK (singleton),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    description text NOT NULL DEFAULT '',
    logo_url text NOT NULL DEFAULT ''
  );
  INSERT INTO radio_stations(name) VALUES ('SitreRadio');

  CREATE TABLE radio_stream_config (
    station_id uuid PRIMARY KEY REFERENCES radio_stations,
    stream_url text NOT NULL DEFAULT '',
    provider text NOT NULL DEFAULT ''
  );
  INSERT INTO radio_stream_config(station_id) SELECT id FROM radio_stations;

  CREATE TABLE radio_presenters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    station_id uuid NOT NULL REFERENCES radio_stations,
    name text NOT NULL,
    biography text NOT NULL DEFAULT '',
    published boolean NOT NULL DEFAULT false,
    UNIQUE(station_id,id)
  );

  CREATE TABLE radio_programs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    station_id uuid NOT NULL REFERENCES radio_stations,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    presenter_id uuid,
    published boolean NOT NULL DEFAULT false,
    UNIQUE(station_id,id),
    FOREIGN KEY(station_id,presenter_id) REFERENCES radio_presenters(station_id,id)
  );
  CREATE INDEX radio_program_presenter ON radio_programs(station_id,presenter_id);

  CREATE TABLE program_schedules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    station_id uuid NOT NULL REFERENCES radio_stations,
    program_id uuid NOT NULL,
    weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
    end_minute smallint NOT NULL CHECK (end_minute BETWEEN 1 AND 2879),
    valid_from date NOT NULL,
    valid_until date,
    superseded boolean NOT NULL DEFAULT false,
    UNIQUE(station_id,id),
    FOREIGN KEY(station_id,program_id) REFERENCES radio_programs(station_id,id),
    CHECK (end_minute > start_minute AND end_minute - start_minute < 1440),
    CHECK (valid_until IS NULL OR valid_until > valid_from)
  );
  CREATE INDEX program_schedules_weeks ON program_schedules(station_id,valid_from,valid_until) WHERE NOT superseded;
  CREATE INDEX program_schedules_program ON program_schedules(station_id,program_id);

  CREATE TABLE program_schedule_exceptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    station_id uuid NOT NULL REFERENCES radio_stations,
    occurrence_date date NOT NULL,
    kind text NOT NULL CHECK (kind IN ('cancel','replace','add')),
    schedule_id uuid,
    program_id uuid,
    start_minute smallint,
    end_minute smallint,
    FOREIGN KEY(station_id,schedule_id) REFERENCES program_schedules(station_id,id),
    FOREIGN KEY(station_id,program_id) REFERENCES radio_programs(station_id,id),
    UNIQUE(schedule_id,occurrence_date),
    CHECK ((kind = 'add') = (schedule_id IS NULL)),
    CHECK (
      (kind = 'cancel' AND program_id IS NULL AND start_minute IS NULL AND end_minute IS NULL)
      OR (kind <> 'cancel' AND program_id IS NOT NULL AND start_minute IS NOT NULL AND end_minute IS NOT NULL
          AND start_minute BETWEEN 0 AND 1439 AND end_minute > start_minute AND end_minute - start_minute < 1440)
    )
  );
  CREATE INDEX radio_exceptions_date ON program_schedule_exceptions(station_id,occurrence_date);

  CREATE TABLE stream_metrics (
    station_id uuid PRIMARY KEY REFERENCES radio_stations,
    provider text NOT NULL,
    observed_at timestamptz NOT NULL,
    connections integer CHECK (connections >= 0),
    peak integer CHECK (peak >= 0)
  );
`)
