/** POWIĄZANIA
 * Cel: link „Pliki cookie” w stopce - otwiera ponownie wspólny baner zgody (KOPIA z portalu).
 * Przy zmianie: zdarzenie z lib/consent.ts (openConsentBanner); baner CookieBanner zamontowany w app/layout.tsx.
 *   Zdarzenie Umami katalog_cookie_ustawienia_klik (lib/track.ts).
 * AUTO używany przez: frontend/src/components/PortalFooter.tsx
 */
"use client";

import { openConsentBanner } from "@/lib/consent";
import { track } from "@/lib/track";

export default function CookieSettingsLink({ className }: { className?: string }) {
  return <button type="button" onClick={() => { track("katalog_cookie_ustawienia_klik"); openConsentBanner(); }} className={className}>Pliki cookie</button>;
}
