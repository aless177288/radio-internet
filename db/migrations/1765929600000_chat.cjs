exports.up = pgm => pgm.sql(`
  INSERT INTO permissions (code) VALUES ('chat.read');

  CREATE TABLE radio_chat_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_name text NOT NULL CHECK (length(btrim(sender_name)) BETWEEN 1 AND 80),
    message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 500),
    sent_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz
  );
  CREATE INDEX radio_chat_messages_recent ON radio_chat_messages (sent_at DESC,id DESC);
`)
