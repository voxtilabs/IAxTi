import type { Metadata } from 'next';
import { GoogleCalendarCallback } from '../../../../../components/google-calendar';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { referrer: 'no-referrer', robots: { index: false, follow: false } };

export default function CallbackGoogle() {
  return <GoogleCalendarCallback />;
}
