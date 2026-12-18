import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import { useCatalog } from "../../context/CatalogContext";
import { useCmsContent } from "../../context/CmsContentContext";
import { CATEGORY_TRANSLATIONS, SERVICE_TRANSLATIONS, TRANSLATIONS } from "../../i18n/translations";
import { Language } from "../../i18n/types";

const BASE_URL = "https://deysla.com";
const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

interface PageSeoMeta {
  title: string;
  description: string;
  robots?: string;
}

const STATIC_PAGE_SEO: Record<Language, Record<string, PageSeoMeta>> = {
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

function upsertLink(rel: string, href: string, hreflang?: string) {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector<HTMLLinkElement>(selector);
  if (!el) {
    el = document.createElement("link");
    el.rel = rel;
    if (hreflang) el.hreflang = hreflang;
    document.head.appendChild(el);
  }
  if (el.href !== href) {
    el.href = href;
  }
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function SeoManager() {
  const location = useLocation();
  const { language } = useLanguage();
  const { categories, products, brands } = useCatalog();
  const { services } = useCmsContent();

  useEffect(() => {
    const rawPath = location.pathname.replace(/\/+$/, "") || "/";

    // Admin routes: noindex, nofollow
    if (rawPath === "/admin" || rawPath.startsWith("/admin/")) {
      document.title = "DEYSLA Admin Portal";
      upsertMeta("name", "robots", "noindex, nofollow");
      return;
    }

    // Determine route language and normalized subPath (without /en or /ar)
    let routeLang: Language = language;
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

    upsertLink("canonical", canonicalUrl);
    upsertLink("alternate", enUrl, "en");
    upsertLink("alternate", arUrl, "ar");
    upsertLink("alternate", enUrl, "x-default");

    // Resolve page-specific title & description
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
          meta =
            routeLang === "ar"
              ? {
                  title: `${product.name}${catName ? ` | ${catName}` : ""} | ديسلا`,
                  description: product.description || TRANSLATIONS.ar.meta.siteDescription,
                }
              : {
                  title: `${product.name}${catName ? ` | ${catName}` : ""} | DEYSLA`,
                  description: product.description || TRANSLATIONS.en.meta.siteDescription,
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
                description: brand.description || TRANSLATIONS.ar.meta.siteDescription,
              }
            : {
                title: `${brand.name} | Authorized DEYSLA Technology Partner`,
                description: brand.description || TRANSLATIONS.en.meta.siteDescription,
              };
      }
    }

    const resolved = meta || STATIC_PAGE_SEO[routeLang][""];
    document.title = resolved.title;
    upsertMeta("name", "description", resolved.description);
    upsertMeta("name", "robots", resolved.robots || DEFAULT_ROBOTS);
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:title", resolved.title);
    upsertMeta("property", "og:description", resolved.description);
    upsertMeta("property", "og:locale", routeLang === "ar" ? "ar_SA" : "en_US");
    upsertMeta("name", "twitter:url", canonicalUrl);
    upsertMeta("name", "twitter:title", resolved.title);
    upsertMeta("name", "twitter:description", resolved.description);
  }, [location.pathname, language, categories, products, brands, services]);

  return null;
}
