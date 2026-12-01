/** POWIĄZANIA
 * Cel: strona firmy /firma/<slug> (SSR, metadane SEO, ISR 300 s) - kanoniczna; pod profilem serwerowy blok
 *   InfoFirmy (fakty z bazy + inne firmy z kategorii i kantonu).
 * Przy zmianie: og:image = company_<id>_main_0.og.jpg z backendu (backend/image_utils.make_og_jpeg; stare firmy
 *   backend/og_backfill.py), gdy go brak - zdjęcie firmy, potem og.png. Po zmianie: Scrape Again w debuggerze FB.
 *   Slug zostaje po zmianie nazwy firmy (np. pks-finanz-gmbh); linkują tu portal i newsletter. Canonical
 *   = company.slug (stare slugi z „ł”/Unicode przekierowuje src/middleware.ts). Tytuł max ~65 znaków (audyt SEO 01.11.2026).
 * AUTO adres strony: /firma/[slug]
 */
import { Metadata } from "next";
import { notFound } from "next/navigation";
import CompanyPageClient from "./CompanyPageClient";
import InfoFirmy from "./InfoFirmy";
import { SITE_URL } from "@/lib/siteUrl";
import { metaDesc } from "@/lib/utils";
import { linkZewnetrzny } from "@/lib/linki";

const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export const revalidate = 300;

type Props = { params: { slug: string } };

async function getCompany(slug: string) {
  try {
    // Try by slug first
    const res = await fetch(`${apiUrl}/companies/by-slug/${slug}`, {
      next: { revalidate: 60 }, // Revalidate every minute for SSG
    });
    if (res.ok) {
      return await res.json();
    }

    // Fallback: if slug is a number, try by ID
    const id = parseInt(slug, 10);
    if (!isNaN(id)) {
      const resById = await fetch(`${apiUrl}/companies/${id}`, {
        next: { revalidate: 60 },
      });
      if (resById.ok) {
        const c = await resById.json();
        // Zarchiwizowana firma: brak publicznej strony (by-slug zwraca wtedy 404, tu to samo dla adresu z id).
        return c?.status === "archived" ? null : c;
      }
    }

    return null;
  } catch {
    return null;
  }
}

const SUFIKS = " | Katalog Firm"; // z szablonu tytułu w layout.tsx
const MAX_TYTUL = 65;

/** Tytuł strony firmy do ~65 znaków: najpierw pełny (nazwa, kategoria, miasto + sufiks), potem coraz krótsze
 * warianty; długą nazwę przycinamy na granicy słowa (audyt SEO 01.11.2026: ~20 tytułów > 70 znaków). */
function tytulFirmy(nazwa: string, kat: string, miasto: string): string | { absolute: string } {
  const pelny = `${nazwa} - ${kat}${miasto ? `, ${miasto}` : ""}`;
  if ((pelny + SUFIKS).length <= MAX_TYTUL) return pelny;
  const zMiastem = miasto ? `${nazwa}, ${miasto}` : nazwa;
  if ((zMiastem + SUFIKS).length <= MAX_TYTUL) return zMiastem;
  if (pelny.length <= MAX_TYTUL) return { absolute: pelny };
  if (zMiastem.length <= MAX_TYTUL) return { absolute: zMiastem };
  const ciete = nazwa.slice(0, MAX_TYTUL - 1);
  return { absolute: (ciete.includes(" ") ? ciete.slice(0, ciete.lastIndexOf(" ")) : ciete).replace(/[\s,.\-|:]+$/, "") };
}

/** og:image do udostępnień (Facebook, WhatsApp). Najpierw JPEG 1200x630 ze zdjęcia firmy (backend robi go obok
 * company_<id>_main_0.webp jako .og.jpg - Facebook słabo radzi sobie z WebP i kwadratem opisanym jako 1200x630),
 * potem samo zdjęcie firmy (bez podawania wymiarów), na końcu og.png katalogu. ?v= z updated_at, bo plik po zmianie
 * zdjęcia ma tę samą nazwę, a Facebook i Cloudflare trzymają obrazek po adresie. */
async function obrazekOg(company: { img?: string | null; updated_at?: string | null }): Promise<{ url: string; wymiary: boolean }> {
  const img = company.img || "";
  if (!img) return { url: `${SITE_URL}/og.png`, wymiary: true };
  if (!img.startsWith("/images/")) return { url: img, wymiary: false };
  const v = company.updated_at ? `?w=${encodeURIComponent(String(company.updated_at).replace(/\D/g, "").slice(0, 14))}` : "";
  if (img.endsWith(".webp")) {
    const og = img.replace(/\.webp$/, ".og.jpg");
    try {
      const r = await fetch(`${apiUrl}${og}`, { method: "HEAD", next: { revalidate: 300 } });
      if (r.ok) return { url: `${SITE_URL}/api${og}${v}`, wymiary: true };
    } catch { /* brak pliku OG - zostaje zdjęcie */ }
  }
  return { url: `${SITE_URL}/api${img}${v}`, wymiary: false };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const company = await getCompany(params.slug);
  if (!company) {
    return {
      title: "Firma nie znaleziona | PolacySzwajcaria",
    };
  }

  const categoryName = company.category || "usługi";
  const city = company.city || "";
  const canton = company.canton || "";
  const location = [city, canton].filter(Boolean).join(", ") || "Szwajcaria";
  const title = tytulFirmy(company.name, categoryName, city);
  const adres = `${SITE_URL}/firma/${company.slug || params.slug}`;

  // Description — strip HTML, prefer short, fallback build w polskim
  const rawDescription = company.short_description ||
    (company.description ? company.description.replace(/<[^>]+>/g, "").trim() : "");
  // Bardzo krótkie opisy firm („Stylizacja brwi”) uzupełniamy o kategorię i miejsce (audyt SEO 05.10).
  const description = rawDescription
    ? metaDesc(rawDescription.length < 70 ? `${company.name}: ${rawDescription}. ${categoryName}, ${location} - polska firma w Szwajcarii.` : rawDescription)
    : `${company.name} — polska firma polonijna w Szwajcarii (${categoryName}, ${location}). Kontakt, opinie i lokalizacja na Katalog Firm.`;

  // Per-firma keywords (long-tail SEO)
  const keywords = [
    company.name,
    `${company.name} ${city}`.trim(),
    `${categoryName} ${city}`.trim(),
    `${categoryName} po polsku ${city}`.trim(),
    `polski ${categoryName} Szwajcaria`,
    `polska firma ${city}`.trim(),
    "polska firma w Szwajcarii",
    "firmy polonijne",
    location,
  ].filter((k) => k && k.length > 1);

  const og = await obrazekOg(company);
  const ogImage = og.url;

  return {
    title,
    description,
    keywords,
    openGraph: {
      title: `${company.name} | Katalog Firm Polonijnych`,
      description,
      type: "website",
      url: adres,
      siteName: "Katalog Firm Polonijnych w Szwajcarii",
      locale: "pl_PL",
      images: [{ url: ogImage, ...(og.wymiary ? { width: 1200, height: 630 } : {}), alt: `${company.name} - ${categoryName} w ${location}` }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${company.name} | Katalog Firm`,
      description,
      images: [ogImage],
    },
    alternates: {
      canonical: adres,
    },
  };
}

export default async function CompanyPage({ params }: Props) {
  const company = await getCompany(params.slug);

  if (!company) {
    notFound();
  }

  const location = [company.city, company.canton].filter(Boolean).join(", ");
  const categorySlug = (company.category_slug || "").toString();
  const breadcrumbItems: Array<{ name: string; item: string }> = [
    { name: "Strona główna", item: SITE_URL },
  ];
  if (company.category && categorySlug) {
    breadcrumbItems.push({
      name: company.category,
      item: `${SITE_URL}/kategoria/${categorySlug}`,
    });
  }
  breadcrumbItems.push({
    name: company.name,
    item: `${SITE_URL}/firma/${company.slug || params.slug}`,
  });
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems.map((b, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: b.name,
      item: b.item,
    })),
  };
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: company.name,
    description: company.short_description || company.description?.replace(/<[^>]*>/g, "").slice(0, 200) || "",
    url: linkZewnetrzny(company.website, "website") || `${SITE_URL}/firma/${company.slug || params.slug}`,
    ...(company.img ? { image: company.img.startsWith("/images/") ? `${SITE_URL}/api${company.img}` : company.img } : {}),
    ...(company.phone ? { telephone: company.phone } : {}),
    ...(company.email ? { email: company.email } : {}),
    address: {
      "@type": "PostalAddress",
      ...(company.address ? { streetAddress: company.address } : {}),
      ...(company.city ? { addressLocality: company.city } : {}),
      ...(company.canton ? { addressRegion: company.canton } : {}),
      ...(company.postal_code && company.postal_code.trim() ? { postalCode: company.postal_code } : {}),
      addressCountry: "CH",
    },
    ...(company.latitude && company.longitude ? {
      geo: {
        "@type": "GeoCoordinates",
        latitude: company.latitude,
        longitude: company.longitude,
      },
    } : {}),
    ...(company.rating && company.rating_count ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: company.rating,
        ratingCount: company.rating_count,
        bestRating: 5,
      },
    } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbData) }}
      />
      <CompanyPageClient company={company} slug={company.slug || params.slug} />
      <InfoFirmy company={company} />
    </>
  );
}

