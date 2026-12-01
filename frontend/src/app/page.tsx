/** POWIĄZANIA
 * Cel: strona główna katalogu (wyszukiwarka, wyszukiwanie AI, filtry, mapa, lista firm z paginacją).
 * Przy zmianie: API /companies/, /categories/, /companies/ai-search, /companies/batch-view, /settings; powrót
 *   ze strony firmy do tych samych wyników (stan w URL). Zdarzenia Umami (lib/track.ts): katalog_szukaj,
 *   katalog_ai_szukaj_wyslane/_blad, katalog_firma_klik, katalog_mapa_firma_klik, katalog_lista_strona_klik itd.
 * AUTO adres strony: /
 */
"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Company, Category } from "@/types";
import { resolveImageUrl } from "@/lib/utils";
import CompanyCard from "@/components/CompanyCard";
import Filters from "@/components/Filters";
import GoogleMap from "@/components/GoogleMap";
import { ConsentPlaceholder } from "@/components/ExternalGate";
import { useConsent } from "@/lib/consent";
import Pagination from "@/components/Pagination";
import { track } from "@/lib/track";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
const googleMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;

// Wszystkie 26 kantonow Szwajcarii — wspolrzedne stolic/miast glownych
const CANTON_COORDS: Record<string, { lat: number; lng: number }> = {
  AG: { lat: 47.3877, lng: 8.0455 },  // Aarau
  AI: { lat: 47.3308, lng: 9.4096 },  // Appenzell Innerrhoden
  AR: { lat: 47.3664, lng: 9.3000 },  // Herisau (Ausserrhoden)
  BE: { lat: 46.9480, lng: 7.4470 },  // Bern
  BL: { lat: 47.4419, lng: 7.7644 },  // Liestal (Basel-Landschaft)
  BS: { lat: 47.5596, lng: 7.5886 },  // Basel-Stadt
  FR: { lat: 46.8060, lng: 7.1620 },  // Fribourg
  GE: { lat: 46.2044, lng: 6.1432 },  // Geneva
  GL: { lat: 47.0407, lng: 9.0668 },  // Glarus
  GR: { lat: 46.8500, lng: 9.5300 },  // Chur (Graubünden)
  JU: { lat: 47.3667, lng: 7.1500 },  // Delémont (Jura)
  LU: { lat: 47.0502, lng: 8.3093 },  // Luzern
  NE: { lat: 46.9925, lng: 6.9311 },  // Neuchâtel
  NW: { lat: 46.9583, lng: 8.3667 },  // Stans (Nidwalden)
  OW: { lat: 46.8771, lng: 8.2519 },  // Sarnen (Obwalden)
  SG: { lat: 47.4244, lng: 9.3767 },  // St. Gallen
  SH: { lat: 47.6979, lng: 8.6347 },  // Schaffhausen
  SO: { lat: 47.2079, lng: 7.5371 },  // Solothurn
  SZ: { lat: 47.0207, lng: 8.6530 },  // Schwyz
  TG: { lat: 47.5536, lng: 9.0556 },  // Frauenfeld (Thurgau)
  TI: { lat: 46.1944, lng: 9.0175 },  // Bellinzona (Ticino)
  UR: { lat: 46.8714, lng: 8.6336 },  // Altdorf (Uri)
  VD: { lat: 46.5197, lng: 6.6323 },  // Lausanne (Vaud)
  VS: { lat: 46.2273, lng: 7.3589 },  // Sion (Valais)
  ZG: { lat: 47.1662, lng: 8.5155 },  // Zug
  ZH: { lat: 47.3769, lng: 8.5417 },  // Zürich
};

type MapBounds = { north: number; south: number; east: number; west: number };
const DEFAULT_CH_BOUNDS: MapBounds = { north: 48.5, south: 45.5, east: 11.0, west: 5.5 };

export default function HomePage() {
  const router = useRouter();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [filteredCompanies, setFilteredCompanies] = useState<Company[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCanton, setSelectedCanton] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [minRating] = useState<number>(0);
  const [sortOrder, setSortOrder] = useState<'newest' | 'random' | 'alphabetical'>('random');
  const [currentPage, setCurrentPage] = useState(1);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(DEFAULT_CH_BOUNDS);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  // Stable total count — cached separately with long TTL so it doesn't "flicker" on cold loads
  const [totalCount, setTotalCount] = useState<number | null>(null);
  // Search state — input value (not bound to live filter; only on submit)
  const [searchInput, setSearchInput] = useState("");
  // Search result IDs in order: AI matches first, substring matches after (no duplicates).
  // null = no active search (show all companies).
  const [searchResultIds, setSearchResultIds] = useState<number[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const PAGE_SIZE = 24;
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

  // ---- Powrót ze strony firmy do tych samych wyników (prośba Pawła 05.10) ----
  // Stan listy (fraza, wynik AI, filtry, strona, kolejność, przewinięcie) trzymamy w sessionStorage.
  // Odtwarzamy go TYLKO po powrocie ze strony firmy (flaga ustawiana na stronie firmy) - zwykłe wejście = czysta lista.
  const restoreRef = useRef<{ page: number; scrollY: number } | null>(null);
  const [restoredOrder, setRestoredOrder] = useState<number[] | null>(null);
  const [restoreReady, setRestoreReady] = useState(false);

  const viewedIdsRef = useRef<Set<number>>(new Set());
  const flushTimerRef = useRef<NodeJS.Timeout | null>(null);

  const flushImpressions = useCallback(() => {
    if (viewedIdsRef.current.size === 0) return;
    const ids = Array.from(viewedIdsRef.current);
    viewedIdsRef.current.clear();
    fetch(`${apiUrl}/companies/batch-view`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids),
    }).catch(() => {});
  }, [apiUrl]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) flushImpressions();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      flushImpressions();
    };
  }, [flushImpressions]);

  const trackImpression = useCallback((companyId: number) => {
    if (viewedIdsRef.current.has(companyId)) return;
    viewedIdsRef.current.add(companyId);
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = setTimeout(flushImpressions, 3000);
  }, [flushImpressions]);

  const goToCompany = (slug?: string, id?: number) => {
    saveListState();
    router.push(`/firma/${slug || id}`);
  };

  const goToAdd = () => {
    track("katalog_firma_dodaj_cta_klik", { z: "hero" });
    router.push(`/dodaj`);
  };

  // Kliknięcie firmy na mapie (pinezka albo lista z klastra) - osobne zdarzenie, żeby odróżnić od listy.
  const goToCompanyFromMap = (slug?: string, id?: number) => {
    track("katalog_mapa_firma_klik", { firma: id ?? slug ?? "" });
    goToCompany(slug, id);
  };

  // Filtry z panelu pod hero (fraza na żywo, branża): zdarzenie katalog_szukaj dopiero po zmianie przez użytkownika
  // (nie przy wejściu i nie przy odtwarzaniu stanu po powrocie ze strony firmy), raz na „uspokojone” zapytanie.
  const filtrUzytkownikaRef = useRef(false);
  const setSearchQueryUser = (q: string) => { filtrUzytkownikaRef.current = true; setSearchQuery(q); };
  const setSelectedCategoryUser = (c: number | null) => { filtrUzytkownikaRef.current = true; setSelectedCategory(c); };

  const resolveImage = (img?: string) => resolveImageUrl(img, apiUrl);

  const withCoords = (company: Company) => {
    if (
      company.latitude !== undefined &&
      company.longitude !== undefined &&
      Number.isFinite(company.latitude) &&
      Number.isFinite(company.longitude)
    ) {
      return { ...company, coords: { lat: company.latitude, lng: company.longitude } };
    }
    const coords = CANTON_COORDS[company.canton as keyof typeof CANTON_COORDS];
    if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
      return { ...company, coords: null };
    }
    return { ...company, coords };
  };

  const isBoundsValid = (b: MapBounds | null) => {
    if (!b) return false;
    const spansOk = (b.north - b.south) < 30 && (b.east - b.west) < 30;
    const inRegion = b.north <= 55 && b.south >= 40 && b.east <= 15 && b.west >= 0;
    return Number.isFinite(b.north) && Number.isFinite(b.south) && Number.isFinite(b.east) && Number.isFinite(b.west) && spansOk && inRegion;
  };

  const baseFiltered = companies.filter((c) => {
    // Active search — filter to combined AI + substring result set
    if (searchResultIds !== null) {
      if (!searchResultIds.includes(c.id)) return false;
    } else if (searchQuery.trim()) {
      // Legacy live filter from Filters component (panel below hero)
      const q = searchQuery.toLowerCase();
      const hit =
        (c.name || "").toLowerCase().includes(q) ||
        (c.short_description || "").toLowerCase().includes(q) ||
        (c.description || "").toLowerCase().includes(q) ||
        (c.city || "").toLowerCase().includes(q) ||
        (c.canton || "").toLowerCase().includes(q) ||
        (c.category || "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (selectedCanton && c.canton !== selectedCanton) return false;
    if (selectedCategory && c.category_id !== selectedCategory) return false;
    if (minRating > 0 && (c.rating || 0) < minRating) return false;
    return true;
  });

  // Search: AI najpierw, potem substring-matche dopisane na koncu (bez duplikatow)
  const runSearch = async (q: string) => {
    const query = q.trim();
    if (!query) {
      setSearchResultIds(null);
      return;
    }
    setSearchLoading(true);
    track("katalog_szukaj", { z_fraza: true, zrodlo: "hero", kategoria: selectedCategory ?? "wszystkie" });
    let aiList: number[] = [];
    let aiOk = false;
    let aiStatus = 0;
    try {
      const res = await fetch(`${apiUrl}/companies/ai-search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      aiStatus = res.status;
      if (res.ok) {
        const data = await res.json();
        aiList = Array.isArray(data.ids) ? data.ids : [];
        aiOk = true;
      }
    } catch {
      /* AI failure — fall back to substring only */
    }

    // Substring matches
    const lq = query.toLowerCase();
    const substringIds = companies
      .filter((c) =>
        (c.name || "").toLowerCase().includes(lq) ||
        (c.short_description || "").toLowerCase().includes(lq) ||
        (c.description || "").toLowerCase().includes(lq) ||
        (c.city || "").toLowerCase().includes(lq) ||
        (c.canton || "").toLowerCase().includes(lq) ||
        (c.category || "").toLowerCase().includes(lq)
      )
      .map((c) => c.id);

    // Merge: AI first, substring after (no duplicates)
    const aiSet = new Set(aiList);
    const merged = [...aiList, ...substringIds.filter((id) => !aiSet.has(id))];
    if (aiOk) track("katalog_ai_szukaj_wyslane", { wyniki_ai: aiList.length, wyniki: merged.length });
    else track("katalog_ai_szukaj_blad", { status: aiStatus, wyniki: merged.length });

    setSearchResultIds(merged);
    setSearchLoading(false);

    setTimeout(() => {
      const target = document.getElementById("oferty");
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const resetSearch = () => {
    track("katalog_szukaj_wyczysc_klik", { zrodlo: "hero" });
    setSearchResultIds(null);
    setSearchInput("");
  };

  const filteredWithBounds = isBoundsValid(mapBounds) && mapsReady
    ? baseFiltered.map(withCoords).filter((enriched) => {
        if (!enriched.coords) return true;
        const { lat, lng } = enriched.coords;
        return (
          lat <= (mapBounds as MapBounds).north &&
          lat >= (mapBounds as MapBounds).south &&
          lng <= (mapBounds as MapBounds).east &&
          lng >= (mapBounds as MapBounds).west
        );
      })
    : baseFiltered.map(withCoords);

  const companiesWithCoordsAll = filteredWithBounds.filter(
    (c): c is Company & { coords: { lat: number; lng: number } } =>
      c.coords !== null && Number.isFinite(c.coords?.lat) && Number.isFinite(c.coords?.lng)
  );

  // Mobile detection
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Fetch companies with stale-while-revalidate caching
  useEffect(() => {
    const CACHE_TTL = 5 * 60 * 1000;
    const COUNT_TTL = 7 * 24 * 60 * 60 * 1000; // 7 dni — tylko liczba, taniej cachowac dlugo

    const getCached = <T,>(key: string, ttl: number = CACHE_TTL): T | null => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const { data, ts } = JSON.parse(raw);
        if (Date.now() - ts > ttl) return null;
        return data as T;
      } catch { return null; }
    };

    const setCache = <T,>(key: string, data: T) => {
      try { localStorage.setItem(key, JSON.stringify({ data, ts: Date.now() })); } catch {}
    };

    const cachedCompanies = getCached<Company[]>('swr_companies');
    const cachedCategories = getCached<Category[]>('swr_categories');
    const cachedSortOrder = getCached<"newest" | "random" | "alphabetical">('swr_sort_order');
    const cachedCount = getCached<number>('swr_total_count', COUNT_TTL);

    // Count cache wczytany od razu — eliminuje "skok" liczby przy zaladowaniu
    if (typeof cachedCount === "number" && cachedCount > 0) {
      setTotalCount(cachedCount);
    }

    if (cachedCompanies && cachedCompanies.length > 0) {
      setCompanies(cachedCompanies);
      setFilteredCompanies(cachedCompanies);
      setTotalCount(cachedCompanies.length);
      setLoading(false);
    }
    if (cachedCategories) {
      setCategories(cachedCategories);
      setLoadingCategories(false);
    }
    if (cachedSortOrder) {
      setSortOrder(cachedSortOrder);
    }

    const fetchData = async () => {
      try {
        const res = await fetch(`${apiUrl}/companies/`);
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const data = await res.json();
        const companiesList: Company[] = Array.isArray(data) ? data : (data.companies || []);
        setCompanies(companiesList);
        setFilteredCompanies(companiesList);
        setTotalCount(companiesList.length);
        setCache('swr_companies', companiesList);
        setCache('swr_total_count', companiesList.length);
      } catch (e: any) {
        if (!cachedCompanies) setError(e.message);
      } finally {
        setLoading(false);
      }

      try {
        const res = await fetch(`${apiUrl}/categories/`);
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const data: Category[] = await res.json();
        setCategories(data);
        setCache('swr_categories', data);
      } catch (e: any) {
        console.error("Failed to fetch categories:", e);
      } finally {
        setLoadingCategories(false);
      }

      try {
        const res = await fetch(`${apiUrl}/settings`);
        if (res.ok) {
          const settings = await res.json();
          const order = settings.sort_order || 'random';
          setSortOrder(order);
          setCache('swr_sort_order', order);
        }
      } catch (e) {
        console.error("Failed to fetch settings:", e);
      }
    };

    fetchData();
  }, [apiUrl]);

  // Load Google Maps API script with delay - tylko po zgodzie na pliki cookie (baner, 18.10.2026)
  const { allowed: mapsAllowed } = useConsent("google-maps");
  useEffect(() => {
    if (!googleMapsKey || typeof window === "undefined" || !mapsAllowed) return;
    if (window.google?.maps) {
      setMapsReady(true);
      return;
    }

    const delayTimer = setTimeout(() => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${googleMapsKey}`;
      script.async = true;
      script.defer = true;
      script.onload = () => setMapsReady(true);
      script.onerror = () => console.error("Failed to load Google Maps API");
      document.head.appendChild(script);
    }, 2000);

    return () => clearTimeout(delayTimer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapsAllowed]);

  // Filter and sort companies
  useEffect(() => {
    // Active search — preserve order (AI first, then substring matches)
    if (searchResultIds !== null) {
      const rank = new Map(searchResultIds.map((id, idx) => [id, idx]));
      const sorted = [...filteredWithBounds].sort(
        (a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999)
      );
      setFilteredCompanies(sorted);
      setCurrentPage(restoreRef.current?.page || 1);
      return;
    }

    const sorted = [...filteredWithBounds].sort((a, b) => {
      if (a.is_promoted && !b.is_promoted) return -1;
      if (!a.is_promoted && b.is_promoted) return 1;
      const ra = a.rating || 0;
      const rb = b.rating || 0;
      if (rb !== ra) return rb - ra;
      return a.name.localeCompare(b.name, "pl");
    });

    setFilteredCompanies(sorted);
    setCurrentPage(restoreRef.current?.page || 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companies, searchQuery, selectedCanton, selectedCategory, minRating, mapBounds, mapsReady, searchResultIds]);

  // katalog_szukaj z panelu filtrów: 1 s po ostatniej zmianie (nie na każdy znak).
  useEffect(() => {
    if (!filtrUzytkownikaRef.current) return;
    const t = setTimeout(() => {
      filtrUzytkownikaRef.current = false;
      track("katalog_szukaj", { z_fraza: !!searchQuery.trim(), zrodlo: "filtr", kategoria: selectedCategory ?? "wszystkie" });
    }, 1000);
    return () => clearTimeout(t);
  }, [searchQuery, selectedCategory]);

  const STATE_KEY = "katalog_stan_listy";
  const BACK_KEY = "katalog_powrot_z_firmy";
  function saveListState() {
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({
        searchInput, searchQuery, searchResultIds, selectedCanton, selectedCategory, sortOrder,
        page: currentPage, scrollY: window.scrollY, order: sortedCompanies.map((c) => c.id),
      }));
      sessionStorage.setItem("katalog_z_listy", "1");
    } catch { /* prywatne okno - bez zapamiętywania */ }
  }

  // Odtworzenie przy powrocie ze strony firmy (raz, przy wejściu na stronę).
  useEffect(() => {
    try {
      if (sessionStorage.getItem(BACK_KEY) !== "1") return;
      sessionStorage.removeItem(BACK_KEY);
      const st = JSON.parse(sessionStorage.getItem(STATE_KEY) || "null");
      if (!st) return;
      restoreRef.current = { page: st.page || 1, scrollY: st.scrollY || 0 };
      setSearchInput(st.searchInput || "");
      setSearchQuery(st.searchQuery || "");
      setSearchResultIds(Array.isArray(st.searchResultIds) ? st.searchResultIds : null);
      setSelectedCanton(st.selectedCanton || "");
      setSelectedCategory(st.selectedCategory ?? null);
      if (st.sortOrder) setSortOrder(st.sortOrder);
      if (Array.isArray(st.order) && st.order.length) setRestoredOrder(st.order);
      setRestoreReady(true);
    } catch { /* uszkodzony zapis - zwykła lista */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Po załadowaniu firm: przewinięcie do miejsca, z którego kliknięto firmę; potem normalne działanie filtrów.
  useEffect(() => {
    if (!restoreReady || loading || !restoreRef.current) return;
    const { scrollY } = restoreRef.current;
    const t1 = setTimeout(() => window.scrollTo(0, scrollY), 60);
    const t2 = setTimeout(() => { window.scrollTo(0, scrollY); restoreRef.current = null; }, 400);
    // Po chwili (gdy dociągną się też ustawienia sortowania) zapamiętana kolejność przestaje być „chroniona”.
    const t3 = setTimeout(() => { restoreDoneRef.current = true; }, 1500);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [restoreReady, loading]);

  // Pierwsza zmiana filtra/sortowania/wyszukiwania przez użytkownika po powrocie = normalna lista.
  const restoreDoneRef = useRef(false);
  useEffect(() => {
    if (restoreDoneRef.current && restoredOrder) setRestoredOrder(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCanton, selectedCategory, searchResultIds, searchQuery, sortOrder]);

  // Przy kliknięciu karty firmy linkiem (nie przez goToCompany) też zapisujemy stan.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement)?.closest?.("a[href*='/firma/']");
      if (a) saveListState();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  });

  const totalPages = Math.max(1, Math.ceil(filteredCompanies.length / PAGE_SIZE));

  // Memoized — przelicz tylko gdy zmienia sie filteredCompanies / sortOrder / searchResultIds.
  // Bez tego Math.random() w 'random' przelicza sie przy KAZDYM renderze
  // (np. przy pisaniu w inpucie), wiec lista wizualnie "tasuje sie".
  const sortedCompanies: Company[] = useMemo(() => {
    const shuffle = (arr: Company[]) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    // Polecane zawsze na gorze i zawsze w losowej kolejnosci miedzy soba
    const promoted = shuffle(filteredCompanies.filter(c => c.is_promoted));
    const regular = filteredCompanies.filter(c => !c.is_promoted);

    if (searchResultIds !== null) {
      // Zwykle firmy w kolejnosci wynikow wyszukiwania (AI najpierw, potem tekstowe)
      return [...promoted, ...regular];
    }

    if (restoredOrder) {
      // Powrót ze strony firmy: dokładnie ta sama kolejność co wcześniej (losowa lista się nie przetasowuje).
      const rank = new Map(restoredOrder.map((id, i) => [id, i]));
      return [...filteredCompanies].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
    }

    if (sortOrder === 'newest') {
      regular.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    } else if (sortOrder === 'alphabetical') {
      regular.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    } else if (sortOrder === 'random') {
      shuffle(regular);
    }
    return [...promoted, ...regular];
  }, [filteredCompanies, sortOrder, searchResultIds, restoredOrder]);
  const paginatedCompanies = sortedCompanies.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  return (
    <div>
      {/* biały odstęp pod paskiem portalu — tylko na stronie głównej katalogu,
          bo granatowe menu i granatowe hero zlewały się w jedno */}
      <div className="h-2 bg-white" aria-hidden="true" />
      {/* HERO — Hays-style navy with pattern + red accent */}
      <section className="relative bg-[#0D2240] text-white overflow-hidden">
        <div className="absolute inset-0 hays-pattern opacity-100 pointer-events-none" />
        <div className="absolute -top-32 -right-32 w-[480px] h-[480px] hays-red-glow pointer-events-none" />
        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-[1.2fr,1fr] items-center">
            <div className="space-y-6">
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.25rem] leading-[1.1] tracking-tight">
                Znajdź <span className="text-[#E1002A]">sprawdzone</span> polskie firmy w&nbsp;Szwajcarii
              </h1>
              <p className="text-base sm:text-lg text-white/70 leading-relaxed max-w-xl">
                {totalCount !== null && (
                  <>
                    <span className="font-semibold text-white">{totalCount}</span> firm w bazie.{" "}
                  </>
                )}
                Przeglądaj na mapie, filtruj po branży i znajdź to, czego szukasz.
              </p>
              {/* Search bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runSearch(searchInput);
                }}
                className="max-w-[600px] bg-white/10 border border-white/20 rounded backdrop-blur-md flex flex-col sm:flex-row overflow-hidden"
              >
                <div className="flex-1 relative flex items-center">
                  <svg className="w-5 h-5 text-white/50 ml-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input
                    type="text"
                    placeholder="Czego szukasz? np. mechanik, tort, paznokcie"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    disabled={searchLoading}
                    // text-base (16px) na iOS prevent auto-zoom przy focusie na inpucie
                    className="flex-1 bg-transparent border-none outline-none px-4 py-4 text-base text-white placeholder:text-white/50 min-w-0 disabled:opacity-60"
                  />
                  {searchResultIds !== null && (
                    <button
                      type="button"
                      onClick={resetSearch}
                      className="mr-2 p-1.5 rounded text-white/60 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
                      aria-label="Wyczyść wyszukiwanie"
                      title="Wyczyść"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={searchLoading}
                  className="bg-[#E1002A] hover:bg-[#B8001F] text-white px-7 py-4 font-medium text-[0.95rem] transition-colors whitespace-nowrap disabled:opacity-70 disabled:cursor-wait inline-flex items-center gap-2 justify-center"
                >
                  {searchLoading ? (
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                    </svg>
                  ) : null}
                  Szukaj
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-3 text-sm text-white/70">
                <Link
                  href="/dodaj"
                  onClick={(e) => { e.preventDefault(); goToAdd(); }}
                  className="text-white hover:text-[#E1002A] font-medium transition-colors inline-flex items-center gap-1"
                >
                  + Dodaj firmę za darmo
                </Link>
                {/* Giełda transportu portalu - zwykłe <a>, bo <Link> dokleiłby basePath /katalog-firm */}
                <a
                  href="/transport/"
                  onClick={() => track("katalog_transport_klik", { z: "hero" })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 font-medium text-white transition-colors hover:border-[#E1002A] hover:bg-[#E1002A]"
                >
                  Szukasz transportu Polska-Szwajcaria? Porównaj wyceny
                  <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            </div>

            {/* MAP */}
            <div
              id="mapa"
              className="relative aspect-square sm:h-[420px] sm:aspect-auto overflow-hidden rounded-md border border-white/10 shadow-2xl bg-white"
            >
              {mapsAllowed ? (
                <GoogleMap
                  companies={filteredWithBounds}
                  onBoundsChange={setMapBounds}
                  onCompanyClick={goToCompanyFromMap}
                  isMobile={isMobile}
                  mapsReady={mapsReady}
                />
              ) : (
                <ConsentPlaceholder service="google-maps" what="Mapa polskich firm w Szwajcarii" height="100%" />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* COMPANY LIST */}
      <section id="oferty" className="bg-[#F5F6F8] py-12 lg:py-16">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
        <Filters
          searchQuery={searchQuery}
          setSearchQuery={setSearchQueryUser}
          selectedCanton={selectedCanton}
          setSelectedCanton={setSelectedCanton}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategoryUser}
          sortOrder={sortOrder}
          setSortOrder={setSortOrder}
          categories={categories}
          loadingCategories={loadingCategories}
          isCategoryDropdownOpen={isCategoryDropdownOpen}
          setIsCategoryDropdownOpen={setIsCategoryDropdownOpen}
          totalResults={filteredCompanies.length}
          companies={companies}
          loading={loading}
        />

          {loading ? (
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <div
                  key={i}
                  className="flex flex-col overflow-hidden rounded-md border border-[#E0E3E8] bg-white animate-pulse"
                >
                  <div className="relative h-48 bg-slate-200" />
                  <div className="flex flex-1 flex-col p-5 space-y-3">
                    <div className="h-5 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-200 rounded w-1/2" />
                    <div className="space-y-2 pt-2">
                      <div className="h-3 bg-slate-200 rounded w-full" />
                      <div className="h-3 bg-slate-200 rounded w-4/5" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCompanies.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center bg-white rounded-md border border-[#E0E3E8]">
              <div className="bg-[#FFF0F3] p-4 rounded-full mb-4">
                <svg className="w-10 h-10 text-[#E1002A]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 9.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-display text-xl font-bold text-[#0D2240]">Nie znaleziono polskich firm</h3>
              <p className="text-[#555] mt-2 max-w-xs">Zmień filtry lub spróbuj innego wyszukiwania.</p>
              <button
                onClick={() => { track("katalog_szukaj_wyczysc_klik", { zrodlo: "brak_wynikow" }); setSearchQuery(""); setSelectedCategory(null); }}
                className="mt-6 font-semibold text-[#E1002A] hover:underline"
              >
                Wyczyść wszystkie filtry
              </button>
            </div>
          ) : (
            <div className="space-y-10">
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {paginatedCompanies.map((item, idx) => {
                  const categoryName = categories.find(c => c.id === item.category_id)?.name || item.category || "Inne";
                  return (
                    <CompanyCard
                      key={item.id}
                      company={item}
                      onNavigate={(slug, id) => {
                        track("katalog_firma_klik", {
                          firma: id ?? slug ?? "", z: "lista", poz: (currentPage - 1) * PAGE_SIZE + idx + 1,
                          wyszukiwanie: searchResultIds !== null,
                        });
                        goToCompany(slug, id);
                      }}
                      resolveImage={resolveImage}
                      trackImpression={trackImpression}
                      categoryName={categoryName}
                    />
                  );
                })}
              </div>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={(p) => { track("katalog_lista_strona_klik", { strona: p }); setCurrentPage(p); }}
              />
            </div>
          )}
        </div>
      </section>

    </div>
  );
}
