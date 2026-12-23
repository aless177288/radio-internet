exports.up = pgm => pgm.sql(`
  ALTER TABLE radio_presenters
    ADD COLUMN message text NOT NULL DEFAULT '',
    ADD COLUMN photo_id uuid REFERENCES media_assets,
    ADD COLUMN photo_alt text NOT NULL DEFAULT '',
    ADD CONSTRAINT radio_presenter_photo_alt CHECK (photo_id IS NULL OR length(photo_alt) > 0);

  CREATE INDEX radio_presenter_photo ON radio_presenters(photo_id);
`)
