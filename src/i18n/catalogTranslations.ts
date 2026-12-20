import { ProductType } from "../data/products";
import { Project } from "../data/projects";
import { Brand } from "../data/brands";

export const PRODUCT_TYPE_AR: Record<string, { name: string; description: string }> = {
  // Networking
  "network-switches": {
    name: "محولات الشبكات المؤسسية",
    description: "محولات شبكة مُدارة وغير مُدارة من الطبقة الثانية والثالثة تدعم PoE+ وتجميع الروابط بسرعة عالية لمراكز البيانات ومباني الشركات.",
  },
  "routers": {
    name: "الموجهات (Routers)",
    description: "موجهات شبكات للمؤسسات والفروع تدعم التوجيه الآمن عبر VPN وموازنة الأحمال واتصال الألياف الضوئية عالي الاعتمادية.",
  },
  "wireless-solutions": {
    name: "حلول الشبكات اللاسلكية",
    description: "نقاط وصول Wi-Fi 6/6E ووحدات تحكم لاسلكية مصممة لتغطية المباني التجارية والجامعات والمستودعات بكفاءة عالية.",
  },
  "media-converters": {
    name: "محولات الوسائط الضوئية",
    description: "محولات ألياف ضوئية إلى نحاس لمدّ الشبكات عبر مسافات طويلة وربط المباني دون فقدان في جودة الإشارة.",
  },
  "industrial-networking": {
    name: "الشبكات الصناعية",
    description: "أجهزة شبكات مقوّاة ومثبتة على سكة DIN مصممة للعمل في البيئات الصناعية القاسية ومصانع الطاقة والنفط والغاز.",
  },
  "transceivers": {
    name: "وحدات الإرسال والاستقبال الضوئية (SFP)",
    description: "وحدات SFP وSFP+ وQSFP متوافقة مع كبرى الشركات المصنعة لنقل البيانات عبر الألياف الضوئية أحادية ومتعددة النمط.",
  },

  // Security Systems
  "cctv-surveillance": {
    name: "أنظمة كاميرات المراقبة CCTV",
    description: "كاميرات مراقبة شبكية عالية الدقة وأجهزة تسجيل NVR مدعومة بتحليلات الفيديو لحماية المنشآت على مدار الساعة.",
  },
  "access-control": {
    name: "أنظمة التحكم بالدخول",
    description: "بوابات ذكية وقارئات بصمة وبطاقات وإدارة صلاحيات الدخول لرفع مستوى الأمن في المكاتب والمجمعات الصناعية.",
  },
  "security-cabling": {
    name: "كابلات الأنظمة الأمنية",
    description: "كابلات متخصصة لأنظمة المراقبة والتحكم بالدخول وإنذار السرقة توفر ثبات الإشارة ومقاومة التداخل الكهرومغناطيسي.",
  },
  "cybersecurity-systems": {
    name: "أنظمة الأمن السيبراني",
    description: "جدران حماية من الجيل التالي وأنظمة منع التسلل وحماية الشبكات المؤسسية من التهديدات الرقمية المتقدمة.",
  },
  "antivirus-edr": {
    name: "حلول مكافحة الفيروسات وحماية النقاط الطرفية",
    description: "أنظمة حماية متقدمة للأجهزة الطرفية والخوادم مع رصد فوري للتهديدات واستجابة تلقائية للحوادث الأمنية.",
  },

  // Communications
  "ip-pbx-systems": {
    name: "أنظمة السنترال الشبكي IP PBX",
    description: "منصات اتصالات موحدة تدعم خطوط SIP وإدارة المكالمات الداخلية والخارجية للمؤسسات متعددة الفروع.",
  },
  "ip-phones": {
    name: "هواتف IP المؤسسية",
    description: "هواتف مكتبية ومؤتمرات عالية الوضوح تدعم تقنية PoE وتتكامل بسلاسة مع أنظمة الاتصال الموحد.",
  },
  "audio-solutions": {
    name: "حلول الصوت والنداء العام (PA)",
    description: "مكبرات صوت سقفية وجدارية ومكبرات طاقة لتوزيع الصوت التجاري وأنظمة النداء العام في المرافق الكبرى.",
  },

  // Structured Cabling
  "copper-cables": {
    name: "كابلات النحاس الشبكية (Cat6 / Cat6A)",
    description: "كابلات نحاسية معزولة وغير معزولة مطابقة لمعايير TIA/EIA لدعم سرعات 1G و10G في المكاتب ومراكز البيانات.",
  },
  "fiber-optic-cables": {
    name: "كابلات الألياف الضوئية",
    description: "كابلات ألياف ضوئية داخلية وخارجية أحادية ومتعددة النمط (OM3/OM4/OS2) للربط الأساسي عالي السرعة.",
  },
  "patch-panels": {
    name: "لوحات التوزيع (Patch Panels)",
    description: "لوحات توزيع نحاسية وضوئية عالية الكثافة لتنظيم التوصيلات داخل كبائن الشبكات وتسهيل الصيانة.",
  },
  "keystone-jacks": {
    name: "مآخذ الشبكة والملحقات",
    description: "مآخذ Keystone وعلب حائط ووصلات Patch Cords أصلية تضمن أداءً معتمداً واستقراراً طويلاً للوصلات.",
  },
  "network-cabinets": {
    name: "كبائن وحوامل الشبكات والخوادم",
    description: "كبائن أرضية وجدارية بمقاسات قياسية 19 بوصة مع أنظمة تهوية وإدارة كابلات احترافية لمراكز البيانات.",
  },

  // Digital Displays & Kiosks
  "led-displays": {
    name: "شاشات LED وجدران الفيديو",
    description: "شاشات عرض احترافية داخلية وخارجية عالية السطوع لغرف العمليات والواجهات التجارية وقاعات المؤتمرات.",
  },
  "digital-signage": {
    name: "شاشات اللافتات الرقمية",
    description: "شاشات تجارية مصممة للتشغيل المستمر مع إدارة مركزية للمحتوى الإعلاني والتوجيهي في المرافق العامة.",
  },
  "interactive-displays": {
    name: "الشاشات التفاعلية الذكية",
    description: "شاشات لمس عالية الدقة لقاعات الاجتماعات والفصول الدراسية تدعم المشاركة اللاسلكية والتعاون الفوري.",
  },
  "kiosk-accessories": {
    name: "الأكشاك التفاعلية والملحقات",
    description: "أكشاك خدمة ذاتية وحوامل شاشات مصممة للاستقبال والمستشفيات والقطاع التجاري وقطاع الضيافة.",
  },

  // Servers & Computing
  "rack-servers": {
    name: "خوادم الرفوف (Rack Servers)",
    description: "خوادم مؤسسية عالية الأداء وقابلة للتوسع لتشغيل التطبيقات الحرجة والمحاكاة الافتراضية وقواعد البيانات.",
  },
  "tower-servers": {
    name: "الخوادم البرجية (Tower Servers)",
    description: "خوادم هادئة وموثوقة مناسبة للشركات المتوسطة والفروع التي تتطلب بنية حوسبة مستقلة وآمنة.",
  },
  "desktops-and-laptops": {
    name: "أجهزة سطح المكتب والمحمولة",
    description: "محطات عمل وأجهزة كمبيوتر تجارية معتمدة تلبي متطلبات فرق العمل الهندسية والإدارية في المؤسسات.",
  },
  "printers-and-supplies": {
    name: "الطابعات ومستلزماتها",
    description: "طابعات ليزرية وشبكية متعددة الوظائف مع أحبار وقطع غيار أصلية للمكاتب ذات الاستخدام الكثيف.",
  },
  "ups-and-pdus": {
    name: "أنظمة الطاقة اللامنقطعة (UPS) ووحدات التوزيع",
    description: "وحدات UPS احتياطية وموزعات طاقة ذكية لحماية الخوادم ومعدات الشبكة من انقطاع أو تذبذب الكهرباء.",
  },

  // Industrial Automation
  "industrial-switches": {
    name: "محولات الشبكات الصناعية",
    description: "محولات صناعية تتحمل درجات الحرارة العالية وتدعم بروتوكولات الحماية الحلقية لاستمرارية خطوط الإنتاج.",
  },
  "control-cables": {
    name: "كابلات التحكم والقياس",
    description: "كابلات معزولة ومحمية لتوصيل حساسات القياس وأنظمة التحكم الآلي PLC/SCADA في المنشآت الصناعية.",
  },
  "instrumentation": {
    name: "أجهزة القياس والتحكم الصناعي",
    description: "معدات قياس ومراقبة دقيقة لدعم كفاءة العمليات التشغيلية والسلامة في مصانع الطاقة والمعالجة.",
  },

  // Fire & Safety Systems
  "fire-detection-and-alarm": {
    name: "أنظمة كشف وإنذار الحريق",
    description: "لوحات إنذار حريق عنونية وتقليدية وكواشف دخان وحرارة معتمدة لحماية المباني والأرواح والممتلكات.",
  },
  "fire-suppression": {
    name: "أنظمة إطفاء الحريق",
    description: "حلول إطفاء تلقائي متخصصة لغرف الخوادم ومراكز البيانات والمنشآت الصناعية وفق المعايير العالمية.",
  },
  "emergency-and-fire-safety": {
    name: "معدات الطوارئ والسلامة من الحريق",
    description: "أنظمة إضاءة الطوارئ ومخارج الهروب ومستلزمات السلامة المهنية لضمان الامتثال لمعايير الدفاع المدني.",
  },
};

export const PROJECT_AR_TRANSLATIONS: Record<
  string,
  {
    title: string;
    category: string;
    clientSector: string;
    location: string;
    shortDescription: string;
    scopeOfWork: string[];
  }
> = {
  "proj-datacenter-infrastructure": {
    title: "تحديث مركز بيانات الحرم المؤسسي عالي الكثافة",
    category: "البنية التحتية والتمديدات",
    clientSector: "القطاع الصناعي والتصنيع",
    location: "الدمام، المنطقة الشرقية، السعودية",
    shortDescription:
      "تنفيذ متكامل لكبائن خوادم من المستوى الثالث مع تمديدات نحاسية محمية Cat6A وأنظمة طاقة لامنقطعة UPS مزدوجة التحويل.",
    scopeOfWork: [
      "العمود الفقري للتمديدات الهيكلية (Cat6A SFTP وألياف OM4)",
      "كبائن خوادم وحوسبة عالية الكثافة",
      "أنظمة بطاريات طاقة احتياطية UPS متكررة",
      "تنظيم تدفق الهواء وعزل الممرات الباردة",
    ],
  },
  "proj-surveillance-access": {
    title: "نظام المراقبة الشبكية والتحكم بالدخول للمنشأة بالكامل",
    category: "الأنظمة الأمنية",
    clientSector: "منشأة شركات تجارية",
    location: "المنطقة الشرقية، السعودية",
    shortDescription:
      "شبكة مراقبة متكاملة تضم أكثر من 120 كاميرا IP مع تحليلات فيديو ذكية وبوابات دخول سريعة بالبصمة والتعرف على الوجه.",
    scopeOfWork: [
      "كاميرات IP عالية الدقة ومصفوفات تخزين NVR",
      "بوابات دخول سريعة للمشاة بتقنية التعرف على الوجه",
      "غرفة عمليات مراقبة أمنية مركزية",
      "أنظمة كشف تسلل محيطية بالأشعة تحت الحمراء",
    ],
  },
  "proj-industrial-scada": {
    title: "شبكة إيثرنت صناعية عالية التحمل وعمود فقري لأنظمة SCADA",
    category: "الأتمتة الصناعية",
    clientSector: "قطاع المرافق ومحطات المعالجة",
    location: "الخبر / الدمام، السعودية",
    shortDescription:
      "تصميم شبكة حلقية مقوّاة مثبتة على سكة DIN لربط وحدات التحكم PLC الموزعة بمنصات المراقبة المركزية SCADA.",
    scopeOfWork: [
      "محولات صناعية مُدارة بسرعة تبديل حلقية عالية",
      "كابلات تحكم وقياس محمية للبيئات الصناعية",
      "حواجز حماية من ارتفاع الجهد في البيئات الكهربائية القاسية",
      "تجميع لوحات تحكم صناعية معزولة",
    ],
  },
  "proj-cloud-voip": {
    title: "منظومة اتصالات VoIP مؤسسية متعددة الفروع وترحيل سحابي آمن",
    category: "الاتصالات والسحابة",
    clientSector: "القطاع المالي وخدمات الشركات",
    location: "الرياض والمنطقة الشرقية، السعودية",
    shortDescription:
      "نشر سنترال شبكي IP PBX عالي التوفر مع خطوط SIP والتعافي السحابي من الكوارث وربط الفروع عبر شبكات VPN مشفرة.",
    scopeOfWork: [
      "خوادم سنترال شبكي IP PBX وربط خطوط SIP",
      "تجهيز أسطول هواتف IP مكتبية جيجابت للمديرين والموظفين",
      "بنية نسخ احتياطي سحابي هجين والتعافي من الكوارث",
      "ربط مشفر آمن بين الفروع عبر أنفاق VPN",
    ],
  },
};

export function getLocalizedProductType(product: ProductType, lang: "en" | "ar") {
  if (lang === "ar") {
    const tr = PRODUCT_TYPE_AR[product.id];
    if (tr) {
      return { name: tr.name, description: tr.description };
    }
  }
  return { name: product.name, description: product.description };
}

export function getLocalizedProject(project: Project, lang: "en" | "ar") {
  if (lang === "ar") {
    const tr = PROJECT_AR_TRANSLATIONS[project.id];
    if (tr) return tr;
  }
  return {
    title: project.title,
    category: project.category,
    clientSector: project.clientSector,
    location: project.location,
    shortDescription: project.shortDescription,
    scopeOfWork: project.scopeOfWork,
  };
}

const DOMAIN_AR_LABELS: Record<string, string> = {
  networking: "الشبكات والربط المؤسسي",
  "security-systems": "الأنظمة الأمنية والمراقبة",
  "structured-cabling": "التمديدات الهيكلية والألياف الضوئية",
  communications: "الاتصالات الموحدة وهواتف IP",
  "digital-displays-and-kiosks": "الشاشات الرقمية والأكشاك التفاعلية",
  "servers-and-computing": "الخوادم والحوسبة المؤسسية",
  "industrial-automation": "الأتمتة والشبكات الصناعية",
  "fire-and-safety-systems": "أنظمة كشف وإطفاء الحريق والسلامة",
};

export function getLocalizedBrandDescription(brand: Brand, lang: "en" | "ar"): string {
  if (lang !== "ar") return brand.description;
  const domainLabels = brand.categoryIds
    .map((id) => DOMAIN_AR_LABELS[id])
    .filter(Boolean);
  if (domainLabels.length > 0) {
    return `شريك تقني معتمد توفر من خلاله ديسلا أجهزة وحلول ${brand.name} الأصلية في مجالات ${domainLabels.join(" و")} بضمان المصنع ودعم هندسي متكامل في السعودية ودول الخليج.`;
  }
  return `شريك تقني عالمي معتمد توفر عبره ديسلا حلول ومعدات ${brand.name} الأصلية للمؤسسات في المملكة العربية السعودية ودول الخليج.`;
}
