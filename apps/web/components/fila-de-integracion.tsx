import type { ReactNode } from 'react';
import estilos from './centro-integraciones.module.css';

export function FilaDeIntegracion({ icono, titulo, estados, descripcion, accion }: {
  icono: ReactNode;
  titulo: string;
  estados: ReactNode;
  descripcion: ReactNode;
  accion?: ReactNode;
}) {
  return (
    <li className={estilos.fila}>
      <span className={estilos.icono}>{icono}</span>
      <div className={estilos.identidad}>
        <h3>{titulo}</h3>
        <span className={estilos.estados}>{estados}</span>
      </div>
      <div className={estilos.descripcion}>{descripcion}</div>
      {accion}
    </li>
  );
}
