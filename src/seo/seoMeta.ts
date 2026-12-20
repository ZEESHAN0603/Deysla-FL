import { CATEGORY_TRANSLATIONS, SERVICE_TRANSLATIONS, TRANSLATIONS } from "../i18n/translations";
import { Language } from "../i18n/types";
import { SERVICES_DATA, Service } from "../data/services";
import { PRODUCT_CATEGORIES, ProductCategory } from "../data/productCategories";
import { PRODUCTS_DATA, ProductType } from "../data/products";
import { BRANDS_DATA, Brand } from "../data/brands";
import { getLocalizedBrandDescription, getLocalizedProductType } from "../i18n/catalogTranslations";

export const BASE_URL = "https://deysla.com";
export const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

export interface PageSeoMeta {
  title: string;
  description: string;
  robots?: string;
}

export interface ResolvedSeoMeta {
  isAdmin: boolean;
  isFilteredQuery: boolean;
  includeHreflang: boolean;
  routeLang: Language;
  dir: "ltr" | "rtl";
  subPath: string;
  canonicalUrl: string;
  enUrl: string;
  arUrl: string;
  xDefaultUrl: string;
  title: string;
  description: string;
  robots: string;
  ogLocale: "en_US" | "ar_SA";
}

const FILTER_QUERY_KEYS = new Set(["sub", "model", "filter", "category", "search", "q"]);

export function normalizeFilterQueryString(search?: string): string {
  if (!search) return "";
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (!query) return "";
  const incoming = new URLSearchParams(query);
  const pairs: Array<[string, string]> = [];
  for (const [key, value] of incoming.entries()) {
    const lowerKey = key.toLowerCase();
    if (FILTER_QUERY_KEYS.has(lowerKey) && value.trim() !== "") {
      pairs.push([lowerKey, value.trim()]);
    }
  }
  if (pairs.length === 0) return "";
  pairs.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  const normalized = new URLSearchParams();
  for (const [k, v] of pairs) {
    normalized.append(k, v);
  }
  return normalized.toString();
}

export function hasFilterQueryParams(search?: string): boolean {
  return normalizeFilterQueryString(search).length > 0;
}

export const STATIC_PAGE_SEO: Record<Language, Record<string, PageSeoMeta>> = {
  en: {
    "": {
      title: TRANSLATIONS.en.meta.siteTitle,
      description: TRANSLATIONS.en.meta.siteDescription,
    },
    "/about": {
      title: "About DEYSLA | Enterprise IT Integrator in KSA, Bahrain & USA",
      description:
        "Learn about DEYSLA IT Solutions: 15+ years delivering enterprise IT hardware, structured cabling, cybersecurity, and ELV systems across Saudi Arabia, Bahrain, and the USA.",
    },
    "/services": {
      title: "Enterprise IT & ELV Services | DEYSLA IT Solutions",
      description:
        "Explore DEYSLA's 10 specialized engineering practices: cybersecurity, physical security, data migration, VoIP, IT infrastructure, ERPNext, cloud, industrial automation, and governance.",
    },
    "/products": {
      title: "Enterprise Hardware & IT Products Catalog | DEYSLA",
      description:
        "Browse authorized Cisco, Fortinet, CommScope, Corning, Dell, and Schneider Electric enterprise switches, firewalls, fiber cabling, servers, and ELV hardware.",
    },
    "/brands": {
      title: "Authorized OEM Technology Partners & Brands | DEYSLA",
      description:
        "DEYSLA partners with 50+ Tier-1 global OEMs including Cisco, Fortinet, CommScope, Corning, Panduit, Dell, Aruba, Hikvision, and Schneider Electric.",
    },
    "/projects": {
      title: "Enterprise Case Studies & Infrastructure Projects | DEYSLA",
      description:
        "Discover DEYSLA's delivered IT infrastructure, fiber optic, cybersecurity, and ELV deployments across oil & gas, healthcare, energy, and commercial sectors in KSA and GCC.",
    },
    "/gallery": {
      title: "Project Gallery & Field Installations | DEYSLA IT Solutions",
      description:
        "View completed data center racks, fiber optic terminations, CCTV control rooms, and enterprise networking installations by DEYSLA engineering teams.",
    },
    "/careers": {
      title: "Careers & Engineering Opportunities | DEYSLA IT Solutions",
      description:
        "Join DEYSLA's certified engineering and enterprise sales teams across Saudi Arabia, Bahrain, and the USA. Explore open technical and infrastructure roles.",
    },
    "/contact": {
      title: "Contact DEYSLA | Saudi Arabia, Bahrain & USA Offices",
      description:
        "Contact DEYSLA IT Solutions in Dammam (KSA), Manama (Bahrain), or Philadelphia (USA) for enterprise RFQs, technical consultations, and SLA support.",
    },
    "/cart": {
      title: "RFQ & Equipment Enquiry List | DEYSLA IT Solutions",
      description: "Review your selected enterprise IT hardware and service items to request an official quotation from DEYSLA.",
      robots: "noindex, follow",
    },
    "/privacy": {
      title: "Privacy Policy | DEYSLA IT Solutions",
      description: "Read DEYSLA IT Solutions' privacy policy detailing how enterprise inquiry, contact, and website data are collected and protected.",
    },
    "/terms": {
      title: "Terms & Conditions | DEYSLA IT Solutions",
      description: "Review the terms and conditions governing the use of DEYSLA IT Solutions' website, product catalog, and enterprise quotation services.",
    },
    "/cookies": {
      title: "Cookie Policy | DEYSLA IT Solutions",
      description: "Understand how DEYSLA IT Solutions uses essential and preference cookies to support bilingual navigation and RFQ functionality.",
    },
  },
  ar: {
    "": {
      title: TRANSLATIONS.ar.meta.siteTitle,
      description: TRANSLATIONS.ar.meta.siteDescription,
    },
    "/about": {
      title: "من نحن | ديسلا لحلول تقنية المعلومات في السعودية والبحرين وأمريكا",
      description:
        "تعرف على شركة ديسلا لحلول تقنية المعلومات: أكثر من 15 عاماً من الخبرة في توريد أجهزة المؤسسات، الكابلات الهيكلية، الأمن السيبراني، وأنظمة التيار الخفيف.",
    },
    "/services": {
      title: "الخدمات الهندسية وحلول تقنية المعلومات المؤسسية | ديسلا",
      description:
        "استكشف مجالات خدمات ديسلا المتخصصة: الأمن السيبراني، الأنظمة الأمنية، ترحيل البيانات، اتصالات VoIP، البنية التحتية، ERPNext، السحابة، والأتمتة الصناعية.",
    },
    "/products": {
      title: "كتالوج الأجهزة والمنتجات التقنية المؤسسية | ديسلا",
      description:
        "تصفح منتجات سيسكو، فورتينت، كومسكوب، كورنينج، ديل، وشنايدر إلكتريك المعتمدة من محولات الشبكات، الجدران النارية، الألياف الضوئية، والخوادم.",
    },
    "/brands": {
      title: "العلامات التجارية وشركاء التقنية المعتمدون | ديسلا",
      description:
        "شراكات ديسلا مع أكثر من 50 شركة عالمية رائدة تشمل Cisco وFortinet وCommScope وCorning وPanduit وDell وAruba وHikvision وSchneider Electric.",
    },
    "/projects": {
      title: "مشاريع البنية التحتية ودراسات الحالة | ديسلا",
      description:
        "استعرض مشاريع ديسلا المنفذة في شبكات المؤسسات، الألياف الضوئية، الأمن السيبراني، وأنظمة التيار الخفيف لقطاعات الطاقة والصحة والأعمال في السعودية والخليج.",
    },
    "/gallery": {
      title: "معرض الأعمال والتنفيذ الميداني | ديسلا لحلول تقنية المعلومات",
      description:
        "شاهد صوراً حقيقية لتجهيزات مراكز البيانات، ربط الألياف الضوئية، غرف المراقبة، ومشاريع الشبكات التي نفذها مهندسو ديسلا.",
    },
    "/careers": {
      title: "الوظائف والفرص الهندسية | ديسلا لحلول تقنية المعلومات",
      description:
        "انضم إلى فريق ديسلا من المهندسين المعتمدين ومتخصصي الحلول المؤسسية في المملكة العربية السعودية والبحرين والولايات المتحدة.",
    },
    "/contact": {
      title: "اتصل بنا | مكاتب ديسلا في السعودية والبحرين والولايات المتحدة",
      description:
        "تواصل مع ديسلا لحلول تقنية المعلومات في الدمام (السعودية)، المنامة (البحرين)، أو فيلادلفيا (أمريكا) لطلبات التسعير والاستشارات الفنية.",
    },
    "/cart": {
      title: "قائمة طلب التسعير (RFQ) | ديسلا لحلول تقنية المعلومات",
      description: "راجع قائمة المعدات والخدمات المحددة لإرسال طلب عرض أسعار رسمي إلى فريق ديسلا.",
      robots: "noindex, follow",
    },
    "/privacy": {
      title: "سياسة الخصوصية | ديسلا لحلول تقنية المعلومات",
      description: "اطلع على سياسة الخصوصية الخاصة بشركة ديسلا لحلول تقنية المعلومات وكيفية حماية بيانات العملاء والاستفسارات.",
    },
    "/terms": {
      title: "الشروط والأحكام | ديسلا لحلول تقنية المعلومات",
      description: "راجع الشروط والأحكام المنظمة لاستخدام موقع ديسلا لحلول تقنية المعلومات وكتالوج المنتجات وطلبات التسعير.",
    },
    "/cookies": {
      title: "سياسة ملفات تعريف الارتباط | ديسلا لحلول تقنية المعلومات",
      description: "تعرف على كيفية استخدام ديسلا لملفات تعريف الارتباط الأساسية وتفضيلات اللغة لتشغيل الموقع بكفاءة.",
    },
  },
};

export interface ResolveSeoOptions {
  fallbackLang?: Language;
  search?: string;
  services?: Service[];
  categories?: ProductCategory[];
  products?: ProductType[];
  brands?: Brand[];
}

export function resolveSeoMeta(pathname: string, options: ResolveSeoOptions = {}): ResolvedSeoMeta {
  const rawPath = pathname.replace(/\/+$/, "") || "/";
  const services = options.services || SERVICES_DATA;
  const categories = options.categories || PRODUCT_CATEGORIES;
  const products = options.products || PRODUCTS_DATA;
  const brands = options.brands || BRANDS_DATA;

  if (rawPath === "/admin" || rawPath.startsWith("/admin/")) {
    return {
      isAdmin: true,
      isFilteredQuery: false,
      includeHreflang: false,
      routeLang: "en",
      dir: "ltr",
      subPath: "/admin",
      canonicalUrl: `${BASE_URL}/admin`,
      enUrl: `${BASE_URL}/en`,
      arUrl: `${BASE_URL}/ar`,
      xDefaultUrl: `${BASE_URL}/en`,
      title: "DEYSLA Admin Portal",
      description: TRANSLATIONS.en.meta.siteDescription,
      robots: "noindex, nofollow",
      ogLocale: "en_US",
    };
  }

  let routeLang: Language = options.fallbackLang || "en";
  let subPath = rawPath;
  if (rawPath === "/ar" || rawPath.startsWith("/ar/")) {
    routeLang = "ar";
    subPath = rawPath.slice(3);
  } else if (rawPath === "/en" || rawPath.startsWith("/en/")) {
    routeLang = "en";
    subPath = rawPath.slice(3);
  } else if (rawPath === "/") {
    subPath = "";
  }

  const canonicalUrl = `${BASE_URL}/${routeLang}${subPath}`;
  const enUrl = `${BASE_URL}/en${subPath}`;
  const arUrl = `${BASE_URL}/ar${subPath}`;

  let meta: PageSeoMeta | undefined = STATIC_PAGE_SEO[routeLang][subPath];

  if (!meta && subPath.startsWith("/services/")) {
    const slug = subPath.slice("/services/".length);
    const svc = services.find((s) => s.slug === slug);
    if (svc) {
      const localized = SERVICE_TRANSLATIONS[routeLang]?.[svc.id];
      const titleText = localized?.title || svc.title;
      const descText = localized?.shortDescription || svc.shortDescription;
      meta =
        routeLang === "ar"
          ? {
              title: `${titleText} | خدمات ديسلا المؤسسية`,
              description: descText,
            }
          : {
              title: `${titleText} | DEYSLA Enterprise Services`,
              description: descText,
            };
    }
  }

  if (!meta && subPath.startsWith("/products/")) {
    const parts = subPath.slice("/products/".length).split("/").filter(Boolean);
    const categorySlug = parts[0];
    const productSlug = parts[1];
    const category = categories.find((c) => c.slug === categorySlug);

    if (productSlug) {
      const product = products.find((p) => p.slug === productSlug || p.id === productSlug);
      if (product) {
        const catName = category
          ? CATEGORY_TRANSLATIONS[routeLang]?.[category.id]?.name || category.name
          : "";
        const localizedProd = getLocalizedProductType(product, routeLang);
        meta =
          routeLang === "ar"
            ? {
                title: `${localizedProd.name}${catName ? ` | ${catName}` : ""} | ديسلا`,
                description: localizedProd.description || TRANSLATIONS.ar.meta.siteDescription,
              }
            : {
                title: `${localizedProd.name}${catName ? ` | ${catName}` : ""} | DEYSLA`,
                description: localizedProd.description || TRANSLATIONS.en.meta.siteDescription,
              };
      }
    } else if (category) {
      const catLocalized = CATEGORY_TRANSLATIONS[routeLang]?.[category.id];
      const catName = catLocalized?.name || category.name;
      const catDesc = catLocalized?.description || category.description;
      meta =
        routeLang === "ar"
          ? {
              title: `${catName} | منتجات ديسلا المؤسسية`,
              description: catDesc,
            }
          : {
              title: `${catName} | DEYSLA Enterprise Hardware`,
              description: catDesc,
            };
    }
  }

  if (!meta && subPath.startsWith("/brands/")) {
    const brandSlug = subPath.slice("/brands/".length);
    const brand = brands.find((b) => b.slug === brandSlug);
    if (brand) {
      meta =
        routeLang === "ar"
          ? {
              title: `${brand.name} | شريك تقنية معتمد لدى ديسلا`,
              description: getLocalizedBrandDescription(brand, routeLang) || TRANSLATIONS.ar.meta.siteDescription,
            }
          : {
              title: `${brand.name} | Authorized DEYSLA Technology Partner`,
              description: brand.description || TRANSLATIONS.en.meta.siteDescription,
            };
    }
  }

  const resolved = meta || STATIC_PAGE_SEO[routeLang][""];
  const normalizedFilterQuery = normalizeFilterQueryString(options.search);
  const isFilteredQuery = normalizedFilterQuery.length > 0;
  const resolvedCanonicalUrl = isFilteredQuery
    ? `${canonicalUrl}?${normalizedFilterQuery}`
    : canonicalUrl;
  const baseRobots = resolved.robots || DEFAULT_ROBOTS;
  const robots = isFilteredQuery ? "noindex, follow" : baseRobots;
  const isNoindex = robots.toLowerCase().includes("noindex");

  return {
    isAdmin: false,
    isFilteredQuery,
    includeHreflang: !isNoindex && !isFilteredQuery,
    routeLang,
    dir: routeLang === "ar" ? "rtl" : "ltr",
    subPath,
    canonicalUrl: resolvedCanonicalUrl,
    enUrl,
    arUrl,
    xDefaultUrl: enUrl,
    title: resolved.title,
    description: resolved.description,
    robots,
    ogLocale: routeLang === "ar" ? "ar_SA" : "en_US",
  };
}
