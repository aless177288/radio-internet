exports.up = pgm => pgm.sql(`
  ALTER TABLE radio_presenters
    ADD COLUMN IF NOT EXISTS message text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS photo_id uuid REFERENCES media_assets,
    ADD COLUMN IF NOT EXISTS photo_alt text NOT NULL DEFAULT '';

  DO $$
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'radio_presenter_photo_alt'
        AND conrelid = 'radio_presenters'::regclass
    ) THEN
      ALTER TABLE radio_presenters
        ADD CONSTRAINT radio_presenter_photo_alt
        CHECK (photo_id IS NULL OR length(photo_alt) > 0);
    END IF;
  END $$;

  CREATE INDEX IF NOT EXISTS radio_presenter_photo ON radio_presenters(photo_id);
`)
