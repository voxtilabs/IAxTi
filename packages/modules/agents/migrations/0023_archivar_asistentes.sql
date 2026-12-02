-- Archivar un asistente (#1435): nada se borra desde la interfaz (SPEC §39).
--
-- Aditiva. Archivar escribe ADEMÁS `active = false`: la versión anterior de la
-- app no conoce esta columna, y el rollback es solo de imagen — con el flag
-- apagado tampoco contesta ahí.
ALTER TABLE agents ADD COLUMN IF NOT EXISTS archived_at timestamptz;
