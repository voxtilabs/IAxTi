'use client';

import { useId } from 'react';

export function DestelloDelAsistente() {
  const gradiente = `destello-${useId().replace(/:/g, '')}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="iaxti-asistente-destello"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke={`url(#${gradiente}) currentColor`}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={gradiente} x1="2" y1="3" x2="22" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--cian-destello-asistente)" />
          <stop offset="1" stopColor="var(--azul-destello-asistente)" />
        </linearGradient>
      </defs>
      <path d="m9 2.8 1.35 4.05a3.42 3.42 0 0 0 2.16 2.16l4.05 1.35-4.05 1.35a3.42 3.42 0 0 0-2.16 2.16L9 17.92l-1.35-4.05a3.42 3.42 0 0 0-2.16-2.16l-4.05-1.35 4.05-1.35a3.42 3.42 0 0 0 2.16-2.16L9 2.8Z" />
      <path d="m18.7 13.2.76 2.28a1.88 1.88 0 0 0 1.19 1.19l2.28.76-2.28.76a1.88 1.88 0 0 0-1.19 1.19l-.76 2.28-.76-2.28a1.88 1.88 0 0 0-1.19-1.19l-2.28-.76 2.28-.76a1.88 1.88 0 0 0 1.19-1.19l.76-2.28Z" />
    </svg>
  );
}
