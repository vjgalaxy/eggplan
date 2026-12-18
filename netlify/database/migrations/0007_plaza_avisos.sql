-- Avisos automáticos en la Plaza: algo nuevo en un stock o en «Se busca».
-- Las migraciones aplicadas no se editan nunca: los cambios van en una migración nueva.

ALTER TABLE chat_messages DROP CONSTRAINT chat_messages_kind_check;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_kind_check CHECK (kind IN ('mensaje', 'anuncio', 'aviso'));

ALTER TABLE chat_messages
  -- Solo en los avisos: qué anuncia y los nombres que lleva (varios seguidos se agrupan en uno).
  ADD COLUMN aviso_tipo    text CHECK (aviso_tipo IN ('stock', 'busca')),
  ADD COLUMN aviso_nombres text[],
  -- Cuándo se amplió un aviso ya publicado: quien tiene la Plaza abierta lo refresca.
  ADD COLUMN edited_at     timestamptz;
CREATE INDEX chat_messages_edited_idx ON chat_messages (edited_at) WHERE edited_at IS NOT NULL;
