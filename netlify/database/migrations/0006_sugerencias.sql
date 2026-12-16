-- Buzón de sugerencias: las familias escriben, la administración consulta.
-- Las migraciones aplicadas no se editan nunca: los cambios van en una migración nueva.

CREATE TABLE suggestions (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cuerpo     text NOT NULL CHECK (char_length(cuerpo) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- NULL = sin leer por la administración.
  read_at    timestamptz
);
CREATE INDEX suggestions_created_idx ON suggestions (created_at DESC);
CREATE INDEX suggestions_user_idx ON suggestions (user_id, created_at DESC);
