-- Ajustes de la comunidad que cambia la administración desde el panel (clave → valor JSON).
-- Las migraciones aplicadas no se editan nunca: los cambios van en una migración nueva.

CREATE TABLE app_settings (
  clave      text PRIMARY KEY,
  valor      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by integer REFERENCES users (id) ON DELETE SET NULL
);

-- Burbuja de novedades: activada por defecto.
INSERT INTO app_settings (clave, valor) VALUES ('burbuja_novedades', 'true');
