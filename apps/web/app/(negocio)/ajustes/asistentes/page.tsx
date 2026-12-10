import { TusAsistentes } from '../../../../components/asistentes/tus-asistentes';

export const dynamic = 'force-dynamic';

/**
 * «Tus asistentes» (#1429): quiénes trabajan en el negocio, cuál le contesta
 * hoy a los clientes y qué puede hacer cada uno. Tiene un acceso propio
 * en Perfil y en la búsqueda.
 */
export default function PaginaTusAsistentes() {
  return (
    <TusAsistentes />
  );
}
