/** POWIĄZANIA
 * Cel: hak before-send skryptu Umami (window.__pszUmamiMask, wstrzykiwany inline w app/layout.tsx przed skryptem Umami):
 *   1) usuwa prywatne tokeny z adresów (segment wyglądający jak token -> ":token", parametry t/token) - linki
 *   /edycja/<token>, /archiwizuj/<token>, /potwierdz/<token> dawały dostęp każdemu, kto widzi statystyki;
 *   2) stały anonimowy identyfikator przy zgodzie na cookies: ciasteczko psz_consent (lib/consent.ts) z wyborem
 *   „accepted” -> p.id = localStorage psz_vid (tworzony przy pierwszym zdarzeniu); brak zgody / „rejected” -> psz_vid
 *   usunięty i p.id skasowane. Umami liczy wtedy sesję jako uuid(website, id), stałą między miesiącami (panel
 *   „Ścieżki użytkowników” w adminie portalu).
 * Przy zmianie: ta sama logika w portalu (web/src/lib/maskujSciezke.ts, napis UMAMI_BEFORE_SEND) - zmieniaj RAZEM.
 *   Reguła tokenów jest też w maskujSciezke() niżej (używa jej lib/track.ts dla pola „z” w link_zewn).
 *   Reakcja na zmianę zgody w trakcie wizyty (umami.identify / usunięcie psz_vid): components/UmamiZdarzenia.tsx.
 * AUTO używany przez: frontend/src/app/layout.tsx, frontend/src/lib/track.ts
 */

const TOKEN = /^[A-Za-z0-9_-]{20,}$/;
const wygladaJakToken = (s: string) => TOKEN.test(s) && /[A-Z_]/.test(s);

/** Ścieżka bez prywatnych tokenów (ta sama reguła co w UMAMI_BEFORE_SEND i w portalu). */
export function maskujSciezke(p: string): string {
  const [sciezka, ...reszta] = p.split("?");
  const czysta = sciezka.split("/").map((s) => (wygladaJakToken(s) ? ":token" : s)).join("/");
  return reszta.length ? `${czysta}?${reszta.join("?").replace(/(^|&)(t|token)=[^&]*/g, "$1$2=:token")}` : czysta;
}

/** Klucz localStorage ze stałym anonimowym identyfikatorem odwiedzającego (tylko przy zgodzie „accepted”). */
export const PSZ_VID = "psz_vid";

/** Skrypt inline (ES5, bez zależności) - musi stać PRZED <script src=".../script.js" data-before-send="__pszUmamiMask">. */
export const UMAMI_BEFORE_SEND = `window.__pszUmamiMask=function(t,p){try{var m=function(u){if(!u)return u;var q=String(u).split("?");var s=q[0].split("/").map(function(x){return /^[A-Za-z0-9_-]{20,}$/.test(x)&&/[A-Z_]/.test(x)?":token":x}).join("/");return q.length>1?s+"?"+q.slice(1).join("?").replace(/(^|&)(t|token)=[^&]*/g,"$1$2=:token"):s};if(p){p.url=m(p.url);p.referrer=m(p.referrer)}}catch(e){}try{if(p){var c=document.cookie.match(/(?:^|;\\s*)psz_consent=([^;]+)/);var w=c?decodeURIComponent(c[1]).split("."):[];if(w[1]==="accepted"){var v=localStorage.getItem("${PSZ_VID}");if(!v){v=window.crypto&&typeof crypto.randomUUID==="function"?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);localStorage.setItem("${PSZ_VID}",v)}p.id=v}else{delete p.id;localStorage.removeItem("${PSZ_VID}")}}}catch(e){}return p};`;
