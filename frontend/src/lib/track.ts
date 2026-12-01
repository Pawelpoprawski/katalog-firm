/** POWIĄZANIA
 * Cel: zdarzenia Umami (window.umami.track) dla panelu „Ścieżki użytkowników” w adminie portalu: pomocnik track(),
 *   globalny nasłuch kliknięć (link_zewn = wyjście na inny host, oraz atrybuty data-zdarzenie w komponentach
 *   serwerowych) i reakcja skryptu na zmianę zgody na cookies (stały identyfikator psz_vid).
 * Przy zmianie: KONWENCJA NAZW (panel na niej polega): małe litery ASCII, <dzial>_<obiekt>_<akcja>, dział = katalog,
 *   akcja: klik (zamiar), wyslane/wyslana/wyslany (sukces potwierdzony przez serwer), blad; max 50 znaków. W data
 *   ŻADNYCH danych osobowych (e-mail, imię, telefon, treść wiadomości, tokeny) - tylko id firmy/kategorii, typ, tryb.
 *   Linki kontaktowe firmy (WWW, social, WhatsApp, mapa) mają atrybut data-bez-link-zewn - liczone jako
 *   katalog_kontakt_klik, nie jako link_zewn. Instalacja nasłuchu: components/UmamiZdarzenia.tsx (raz w layout.tsx).
 *   Hak before-send skryptu Umami: lib/umamiMask.ts. Ten sam pomocnik w portalu (web) - nazwy link_zewn i zasady wspólne.
 * AUTO używany przez: frontend/src/app/archiwizuj/[token]/page.tsx, frontend/src/app/companies/[slug]/page.tsx, frontend/src/app/dodaj/page.tsx, frontend/src/app/edycja/[token]/page.tsx, frontend/src/app/firma/[slug]/CompanyPageClient.tsx, frontend/src/app/kategoria/[slug]/CategoryPageClient.tsx, frontend/src/app/konto/edytuj/[id]/page.tsx, frontend/src/app/konto/page.tsx (+9, pełna lista: POWIAZANIA.md)
 */
import { maskujSciezke, PSZ_VID } from "@/lib/umamiMask";

export type DaneZdarzenia = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: {
      track: (name: string, data?: DaneZdarzenia) => unknown;
      identify?: (id: string, data?: DaneZdarzenia) => unknown;
    };
  }
}

const MAX_WARTOSC = 100; // wartości w data mają być krótkie

/** Zdarzenie Umami; no-op na serwerze i gdy skrypt Umami jeszcze się nie wczytał / jest zablokowany. */
export function track(name: string, data?: DaneZdarzenia): void {
  if (typeof window === "undefined") return;
  try {
    if (!window.umami?.track) return;
    if (!data) {
      window.umami.track(name);
      return;
    }
    const krotkie: DaneZdarzenia = {};
    for (const [k, v] of Object.entries(data)) {
      krotkie[k] = typeof v === "string" ? v.slice(0, MAX_WARTOSC) : v;
    }
    window.umami.track(name, krotkie);
  } catch {
    /* statystyki nigdy nie psują strony */
  }
}

/** Bieżąca ścieżka bez query i bez prywatnych tokenów (np. /edycja/<token> -> /edycja/:token). */
export function sciezkaBezTokenow(): string {
  try {
    return maskujSciezke(window.location.pathname);
  } catch {
    return "";
  }
}

// Atrybuty dla komponentów serwerowych (bez onClick): data-zdarzenie="katalog_..." + data-zdarzenie-<klucz>="wartość".
// Własny atrybut zamiast data-umami-event: skrypt Umami przy <a data-umami-event> robi preventDefault i pełne
// przeładowanie strony (psuje nawigację next/link).
const ATR = "data-zdarzenie";

function zdarzenieZAtrybutow(el: Element): void {
  const nazwa = el.getAttribute(ATR);
  if (!nazwa) return;
  const data: DaneZdarzenia = {};
  for (const a of Array.from(el.attributes)) {
    // liczby jako liczby (id firmy) - tak samo jak z track() w komponentach klienckich
    if (a.name.startsWith(`${ATR}-`)) data[a.name.slice(ATR.length + 1)] = /^\d{1,9}$/.test(a.value) ? Number(a.value) : a.value;
  }
  track(nazwa, Object.keys(data).length ? data : undefined);
}

/**
 * Jeden globalny nasłuch kliknięć (capture): link_zewn dla linków http(s) na inny host niż location.host
 * (pomija elementy z data-bez-link-zewn, np. kontakt firmy) oraz zdarzenia z atrybutów data-zdarzenie.
 * Zwraca funkcję sprzątającą. Wołać raz (components/UmamiZdarzenia.tsx).
 */
export function zainstalujNasluchKlikniec(): () => void {
  if (typeof document === "undefined") return () => {};
  const onClick = (e: MouseEvent) => {
    try {
      if (e.type === "auxclick" && e.button !== 1) return; // auxclick = tylko środkowy przycisk (nowa karta)
      const cel = e.target as Element | null;
      if (!cel?.closest) return;
      const zAtrybutem = cel.closest(`[${ATR}]`);
      if (zAtrybutem) zdarzenieZAtrybutow(zAtrybutem);
      const a = cel.closest("a[href]") as HTMLAnchorElement | null;
      if (!a || a.closest("[data-bez-link-zewn]")) return;
      const url = new URL(a.href, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") return; // mailto:, tel: itp. to nie wyjścia
      if (url.host === window.location.host) return;
      track("link_zewn", { host: url.host, z: sciezkaBezTokenow() });
    } catch {
      /* ignorujemy */
    }
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("auxclick", onClick, true);
  };
}

/** Stały anonimowy identyfikator (tylko przy zgodzie): istniejący z localStorage albo nowy. */
export function pobierzVid(): string | null {
  try {
    let v = localStorage.getItem(PSZ_VID);
    if (!v) {
      v = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      localStorage.setItem(PSZ_VID, v);
    }
    return v;
  } catch {
    return null;
  }
}

export function usunVid(): void {
  try {
    localStorage.removeItem(PSZ_VID);
  } catch {
    /* prywatne okno / zablokowany storage */
  }
}
