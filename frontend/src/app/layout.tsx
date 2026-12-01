/** POWIĄZANIA
 * Cel: root layout katalogu: wspólny pasek i stopka portalu, menu z API portalu (odświeżane co 10 min), kurs
 *   CHF, weryfikacja Google, skrypt Umami z hakiem before-send (lib/umamiMask.ts) i zdarzeniami (UmamiZdarzenia).
 * Przy zmianie: menu z portalu (PORTAL_MENU_URL -> web /api/menu); basePath /katalog-firm; skrypt Umami i hak
 *   before-send trzymaj jak w portalu (web/src/app/layout.tsx).
 * AUTO plik specjalny Next.js (layout) - ładowany przez framework, nie przez import
 */
import type { Metadata } from "next";
import { Roboto, Roboto_Slab } from "next/font/google";
import "./globals.css";
import AppShell from "./AppShell";
import PortalBar, { type PortalNavItem } from "@/components/PortalBar";
import PortalFooter from "@/components/PortalFooter";
import CookieBanner from "@/components/CookieBanner";
import UmamiZdarzenia from "@/components/UmamiZdarzenia";
import { UMAMI_BEFORE_SEND } from "@/lib/umamiMask";
import { SITE_URL } from "@/lib/siteUrl";
import { SOCIAL } from "@/lib/social";

// Menu wspólnego paska — z API portalu (jedno źródło prawdy: baza menu portalu,
// edytowana w adminie). Lokalnie na serwerze (127.0.0.1:3200), odświeżane co 10 min.
const PORTAL_MENU_URL = process.env.PORTAL_MENU_URL || "http://127.0.0.1:3200/api/menu/";

// Kurs CHF→PLN do tickera w pasku (jak na portalu — frankfurter.app, cache 1 h).
async function getChfPln(): Promise<string | null> {
  try {
    const res = await fetch("https://api.frankfurter.app/latest?from=CHF&to=PLN", {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { rates?: { PLN?: number } };
    const v = data?.rates?.PLN;
    return typeof v === "number" ? v.toFixed(2).replace(".", ",") : null;
  } catch {
    return null;
  }
}

async function getPortalNav(): Promise<PortalNavItem[]> {
  try {
    const res = await fetch(PORTAL_MENU_URL, { next: { revalidate: 600 } });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return []; // portal niedostępny → sam pasek logo, bez menu
  }
}

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

// Czcionki przez next/font (self-hosted, bez <link> do Google Fonts): Cloudflare Fonts podmieniał te <link> w <head>
// na inline <style> i React zgłaszał błędy hydratacji #418/#423 na KAŻDEJ stronie katalogu (re-render po stronie
// klienta). Tak samo robią portal i praca.
const roboto = Roboto({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "700"],
  variable: "--font-body",
  display: "swap",
});
const robotoSlab = Roboto_Slab({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Polskie firmy w Szwajcarii — Katalog Firm Polonijnych",
    template: "%s | Katalog Firm",
  },
  description:
    "Katalog polskich firm i usług w Szwajcarii: fryzjerzy, gastronomia, transport, finanse, beauty, edukacja i zdrowie. Dodaj swoją firmę za darmo.",
  keywords: [
    "polskie firmy w Szwajcarii",
    "katalog firm polonijnych",
    "polskie usługi Szwajcaria",
    "firmy polonijne",
    "Polacy w Szwajcarii",
    "polski biznes Szwajcaria",
    "polscy przedsiębiorcy w Szwajcarii",
    "firmy polskie Zürich",
    "firmy polskie Bern",
    "firmy polskie Genewa",
    "katalog-firm.ch",
    "dodaj firmę za darmo",
  ],
  authors: [{ name: "Natalia & Paweł Poprawscy" }],
  creator: "PolacySzwajcaria",
  publisher: "PolacySzwajcaria",
  robots: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    title: "Polskie firmy w Szwajcarii — Katalog Firm Polonijnych",
    description:
      "100+ sprawdzonych polskich firm i usług w Szwajcarii. Znajdź firmę polonijną w swoim kantonie. Dodaj swoją za darmo.",
    type: "website",
    url: SITE_URL,
    siteName: "Katalog Firm Polonijnych w Szwajcarii",
    locale: "pl_PL",
    images: [
      {
        url: `${SITE_URL}/og.png`,
        width: 1200,
        height: 630,
        alt: "Polskie firmy w Szwajcarii — Katalog Firm",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Polskie firmy w Szwajcarii — Katalog Firm Polonijnych",
    description: "100+ sprawdzonych polskich firm i usług w Szwajcarii. Dodaj swoją za darmo.",
    images: [`${SITE_URL}/og.png`],
  },
  alternates: {
    canonical: SITE_URL,
  },
  // icons handled automatically by App Router via src/app/favicon.ico, icon.png, apple-icon.png
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION,
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [portalNav, chfRate] = await Promise.all([getPortalNav(), getChfPln()]);
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}#organization`,
        name: "Polskie Usługi w Szwajcarii",
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/logo.png`,
          width: 512,
          height: 512,
        },
        description: "Największy katalog polskich firm i usług w Szwajcarii",
        foundingDate: "2024",
        sameAs: [...Object.values(SOCIAL), "https://polacyszwajcaria.com"],
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}#website`,
        url: SITE_URL,
        name: "Katalog Firm Polonijnych w Szwajcarii",
        description: "Katalog polskich firm i usług w Szwajcarii. Znajdź sprawdzone firmy polonijne.",
        publisher: { "@id": `${SITE_URL}#organization` },
        inLanguage: "pl-PL",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      }
    ]
  };

  return (
    <html lang="pl">
      <head>
        {/* viewport set via metadata export — no duplicate here */}
        <meta name="theme-color" content="#E1002A" />
        {/* manifest z basePath — bez niego przeglądarka prosi o /manifest.json z roota domeny (404) */}
        <link rel="manifest" href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/manifest.json`} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {/* Umami self-hosted — jeden wspólny website całej domeny polacyszwajcaria.com
            (portal + /praca-w-szwajcarii + /katalog-firm). before-send (lib/umamiMask.ts, jak w portalu): tokeny
            z linków /edycja, /archiwizuj, /potwierdz nie trafiają do Umami + stały anonimowy id (psz_vid) tylko przy
            zgodzie na cookies. Inline skrypt MUSI stać przed skryptem Umami. */}
        <script dangerouslySetInnerHTML={{ __html: UMAMI_BEFORE_SEND }} />
        <script defer src="https://stats.polacyszwajcaria.com/script.js" data-website-id="483d2f9a-9d4c-4412-8c95-d8fd52cae895" data-before-send="__pszUmamiMask" />
      </head>
      <body className={`${roboto.variable} ${robotoSlab.variable} bg-white text-slate-900 antialiased font-sans`}>
        <PortalBar nav={portalNav} chfRate={chfRate} />
        <AppShell>{children}</AppShell>
        <PortalFooter />
        {/* Baner zgody na pliki cookie - wybór wspólny z portalem i pracą (ciasteczko psz_consent) */}
        <CookieBanner />
        {/* Zdarzenia Umami: link_zewn, data-zdarzenie, identify po zmianie zgody (lib/track.ts) */}
        <UmamiZdarzenia />
      </body>
    </html>
  );
}

