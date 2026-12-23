exports.up = pgm => pgm.sql(`
  INSERT INTO permissions (code) VALUES ('magazine.manage'), ('magazine.publish');

  CREATE TABLE magazine_cover (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    media_id uuid REFERENCES media_assets,
    alt text NOT NULL DEFAULT '',
    credit text NOT NULL DEFAULT '',
    CHECK (media_id IS NULL OR btrim(alt) <> '')
  );
  INSERT INTO magazine_cover DEFAULT VALUES;

  CREATE TABLE magazine_articles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title text NOT NULL,
    category text NOT NULL CHECK (category IN ('personajes','lugares','efemerides','fotografias')),
    summary text NOT NULL,
    body text NOT NULL,
    source_url text NOT NULL DEFAULT '',
    credit text NOT NULL DEFAULT '',
    published_at timestamptz
  );
  CREATE INDEX magazine_published ON magazine_articles (published_at DESC) WHERE published_at IS NOT NULL;

  CREATE TABLE magazine_photos (
    article_id uuid NOT NULL REFERENCES magazine_articles ON DELETE CASCADE,
    media_id uuid NOT NULL REFERENCES media_assets,
    position smallint NOT NULL,
    alt text NOT NULL CHECK (btrim(alt) <> ''),
    PRIMARY KEY (article_id, media_id),
    UNIQUE (article_id, position)
  );
  CREATE INDEX magazine_photos_media ON magazine_photos (media_id);

  CREATE TABLE magazine_contributions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    email text NOT NULL,
    story text NOT NULL,
    source_url text NOT NULL DEFAULT '',
    received_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz
  );

  INSERT INTO magazine_articles (slug,title,category,summary,body,source_url,credit,published_at)
  VALUES (
    'revolucionarios-de-anahuac',
    'Revolucionarios de Anáhuac, Nuevo León',
    'personajes',
    'Un pequeño homenaje a tres revolucionarios que vivieron en el municipio de Anáhuac.',
    $body$Un pequeño homenaje a estos revolucionarios que vivieron en nuestro querido municipio de Anáhuac, Nuevo León.

## Don José Morales Leos

Según la semblanza de la revista, participó con las fuerzas revolucionarias en Piedras Negras. Tras la fundación de Anáhuac se estableció cerca de la Plaza Rosita, donde vivió hasta su muerte.

## Capitán Julio Pérez de Hoyos

La semblanza señala que nació en Candela, Coahuila, y se incorporó a las fuerzas revolucionarias en 1913. Fue uno de los fundadores de Anáhuac y trabajó en la construcción de la presa Don Martín. La revista indica que reunió estos datos de constancias en poder de Humberto Pérez Zarate.

## Don Eduardo Palomares Arévalo

La semblanza cuenta que fue líder minero en Nueva Rosita, Coahuila. En la década de 1930 llegó a Camarón, Nuevo León, y más adelante defendió a campesinos del distrito de riego. La revista atribuye estos datos a su nieto Josué Palomares.$body$,
    'https://www.facebook.com/permalink.php?story_fbid=pfbid02q8D9ZTzvZne1rz84CBqFrF2SGGwGR26iLoADx4bFHnLcwcyVCLSVrdQUiAYqhLsHl&id=100065259062525',
    'Revista Anáhuac Magazzine', now()
  );
`)
