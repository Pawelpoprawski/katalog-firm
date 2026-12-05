/** POWIĄZANIA
 * Cel: KOPIA banera zgody na pliki cookie z portalu (web/src/components/consent/CookieBanner.tsx), kolory wpisane na sztywno.
 * Przy zmianie: tekst i wygląd trzymaj jak w portalu i w drugim repo; logika w lib/consent.ts (wspólne ciasteczko psz_consent).
 *   Zdarzenie Umami katalog_cookie_wybor_klik (lib/track.ts).
 * AUTO używany przez: frontend/src/app/layout.tsx
 */
"use client";

// Ten sam baner co na portalu: wybór raz dla całej domeny (portal, katalog, praca). „Odrzucam” blokuje treści zewnętrzne
// (Google Maps, GetYourGuide; YouTube od 20.11.2026 bez zgody). Linki do polityki bez basePath - jedna polityka na portalu.

import { useEffect, useState } from "react";
import { onConsentOpen, readConsent, saveConsent, type ConsentChoice } from "@/lib/consent";
import { track } from "@/lib/track";

export default function CookieBanner() {
  const [open, setOpen] = useState(false); // decyzja po zamontowaniu (SSR nie zna ciasteczka)
  useEffect(() => {
    if (!readConsent()) setOpen(true);
    return onConsentOpen(() => setOpen(true));
  }, []);
  if (!open) return null;

  function choose(c: ConsentChoice) {
    track("katalog_cookie_wybor_klik", { wybor: c, z: "baner" });
    saveConsent(c);
    setOpen(false);
  }

  // Od 05.12.2026 (Paweł: „zmniejsz baner cookie do minimum”) wszędzie jeden niski pasek na dole; wcześniej karta
  // zasłaniała na telefonie ok. połowy ekranu. Odmowa tak samo łatwa jak zgoda (dwa równe przyciski).
  return (
    <div role="dialog" aria-live="polite" aria-label="Pliki cookie"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-[#ECEEF1] bg-white/95 px-3 py-2 shadow-[0_-6px_20px_-12px_rgba(13,34,64,0.3)] backdrop-blur sm:px-4">
      <div className="mx-auto flex max-w-[1120px] items-center gap-2 sm:gap-3">
        <p className="min-w-0 flex-1 text-[11px] leading-snug text-[#3A4658] sm:text-xs">
          Bez reklam. Za zgodą: statystyki (losowy numer) i treści z zewnątrz (mapy Google, wycieczki).{" "}
          <a href="/polityka-prywatnosci/#cookies" className="font-semibold text-[#E1002A]">Szczegóły</a>
        </p>
        <button onClick={() => choose("rejected")}
          className="shrink-0 rounded-lg border border-[#16243B]/20 bg-white px-3 py-2 text-xs font-bold text-[#16243B] transition hover:border-[#16243B]">
          Odrzucam
        </button>
        <button onClick={() => choose("accepted")}
          className="shrink-0 rounded-lg bg-[#0D2240] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#1B3A63]">
          Akceptuję
        </button>
      </div>
    </div>
  );
}
