-- El historial de cada asistente (#1439): una foto completa de su
-- configuración por cada cambio, para poder volver a cualquiera.
--
-- Guarda la FOTO y no la diferencia: volver es aplicar una fila, sin
-- reconstruir una cadena que se rompe si falta un eslabón.
--
-- No hay relleno para los asistentes que ya existen, a propósito: el primer
-- cambio guarda antes cómo estaba. Así también queda lo que haya editado una
-- versión anterior de la app, que no conoce esta tabla (el rollback es solo
-- de imagen).
CREATE TABLE IF NOT EXISTS agent_versions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  -- CASCADE: la versión es del asistente. Desde la interfaz no se borra
  -- ninguno (se archiva, #1435).
  agent_id   uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  -- 1, 2, 3… por asistente: es lo que la persona nombra («la 4»).
  numero     integer NOT NULL,
  config     jsonb NOT NULL,
  -- El evento al que pertenece: «Navidad», «Cyber». Null si nadie la nombró.
  nombre     text,
  -- Si nació de volver, a cuál se volvió.
  vuelve_a   integer,
  actor      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, numero)
);

CREATE INDEX IF NOT EXISTS agent_versions_tenant_agent_idx
  ON agent_versions (tenant_id, agent_id, numero DESC);

ALTER TABLE agent_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_versions FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'agent_versions') THEN
    CREATE POLICY tenant_isolation ON agent_versions
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END $$;
