/** POWIĄZANIA
 * Cel: globalny komponent statystyk Umami (raz w app/layout.tsx): nasłuch kliknięć (link_zewn + atrybuty
 *   data-zdarzenie) i reakcja na zmianę zgody na cookies w trakcie wizyty - „accepted” -> umami.identify(psz_vid)
 *   (czyści cache sesji w skrypcie Umami, kolejne zdarzenia idą ze stałym id), „rejected” -> usunięcie psz_vid.
 * Przy zmianie: logika w lib/track.ts (nasłuch, psz_vid) i lib/umamiMask.ts (hak before-send, który ustawia/kasuje p.id
 *   przy każdym zdarzeniu); zdarzenie okna „psz-consent” emituje lib/consent.ts. Ten sam mechanizm w portalu (web).
 * AUTO używany przez: frontend/src/app/layout.tsx
 */
"use client";

import { useEffect } from "react";
import { readConsent } from "@/lib/consent";
import { pobierzVid, usunVid, zainstalujNasluchKlikniec } from "@/lib/track";

export default function UmamiZdarzenia() {
  useEffect(() => zainstalujNasluchKlikniec(), []);

  useEffect(() => {
    let poprzedni = readConsent()?.choice ?? null;
    const onZgoda = () => {
      try {
        const wybor = readConsent()?.choice ?? null;
        if (wybor === poprzedni) return; // „Pokaż” (allowOnce) też emituje psz-consent - bez zmiany wyboru nic nie robimy
        poprzedni = wybor;
        if (wybor === "accepted") {
          const vid = pobierzVid();
          if (vid) window.umami?.identify?.(vid);
        } else if (wybor === "rejected") {
          usunVid();
        }
      } catch {
        /* statystyki nigdy nie psują strony */
      }
    };
    window.addEventListener("psz-consent", onZgoda);
    return () => window.removeEventListener("psz-consent", onZgoda);
  }, []);

  return null;
}
