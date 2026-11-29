export type StorefrontMainSection =
  | 'الكل'
  | 'ملابس'
  | 'أحذية'
  | 'إكسسوارات'
  | 'الأكثر مبيعاً'
  | 'تخفيضات';

export type SeoRobotsDirective = 'index, follow' | 'noindex, follow' | 'noindex, nofollow';

export interface SeoSectionDefinition {
  slug: string;
  path: string;
  label: string;
  mainSection: StorefrontMainSection;
  subCategory: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultKeywords: string;
}

export interface SeoPageConfig {
  slug: string;
  path: string;
  label: string;
  title: string;
  description: string;
  keywords: string;
  ogImage: string;
  robots: SeoRobotsDirective;
  canonicalUrl: string;
  updatedAt?: string;
}

export interface SeoGlobalConfig {
  siteName: string;
  titleTemplate: string;
  defaultDescription: string;
  defaultKeywords: string;
  defaultOgImage: string;
  siteUrl: string;
  twitterHandle: string;
  allowIndexing: boolean;
  googleVerification: string;
  organizationPhone: string;
}

export const DEFAULT_OG_IMAGE = '/assets/aistudio/Glossy_Pink-Orange_Fashion_M_Icon_b2dfad2e.png';

export const SEO_SECTIONS: SeoSectionDefinition[] = [
  {
    slug: 'home',
    path: '/',
    label: 'الصفحة الرئيسية للمتجر',
    mainSection: 'الكل',
    subCategory: 'الكل',
    defaultTitle: 'مودانا للأزياء | تسوق أحدث الملابس والأحذية والإكسسوارات',
    defaultDescription:
      'اكتشف تشكيلة مودانا العصرية من الملابس النسائية والرجالية والأطفال والأحذية والإكسسوارات بأفضل الأسعار مع توصيل سريع وخدمة عملاء مباشرة.',
    defaultKeywords: 'مودانا, متجر أزياء, ملابس نسائية, ملابس رجالية, ملابس أطفال, أحذية, إكسسوارات, تسوق أونلاين',
  },
  {
    slug: 'clothing',
    path: '/section/clothing',
    label: 'قسم الملابس (نسائي، رجالي، أطفال)',
    mainSection: 'ملابس',
    subCategory: 'الكل',
    defaultTitle: 'تشكيلة الملابس العصرية | نسائي ورجالي وأطفال – مودانا',
    defaultDescription:
      'تصفح أحدث صيحات الملابس النسائية والرجالية وملابس الأطفال في متجر مودانا بخامات مختارة ومقاسات متنوعة وتوصيل سريع لباب المنزل.',
    defaultKeywords: 'ملابس مودانا, أزياء نسائية, أزياء رجالية, ملابس أطفال, فساتين, قمصان, بناطيل',
  },
  {
    slug: 'women',
    path: '/section/women',
    label: 'ملابس نسائية',
    mainSection: 'ملابس',
    subCategory: 'نسائي',
    defaultTitle: 'أزياء وملابس نسائية فاخرة | فساتين وعبايات – مودانا',
    defaultDescription:
      'تسوقي أجمل الفساتين والعبايات والبلوزات النسائية العصرية من مودانا بجودة عالية ومقاسات متعددة مع عروض موسمية وتوصيل سريع.',
    defaultKeywords: 'ملابس نسائية, فساتين سهرة, عبايات, بلوزات نسائية, أزياء نسائية مودانا',
  },
  {
    slug: 'men',
    path: '/section/men',
    label: 'ملابس رجالية',
    mainSection: 'ملابس',
    subCategory: 'رجالي',
    defaultTitle: 'ملابس رجالية أنيقة | قمصان وبناطيل وجاكيتات – مودانا',
    defaultDescription:
      'اطلب أحدث القمصان والبناطيل والجاكيتات والأطقم الرجالية الكاجوال والرسمية من متجر مودانا بجودة ممتازة وتوصيل سريع.',
    defaultKeywords: 'ملابس رجالية, قمصان رجالي, بناطيل رجالي, جاكيتات وبليزر, أزياء رجالية مودانا',
  },
  {
    slug: 'kids',
    path: '/section/kids',
    label: 'ملابس أطفال',
    mainSection: 'ملابس',
    subCategory: 'أطفال',
    defaultTitle: 'ملابس أطفال مريحة وعصرية | أطقم وفساتين – مودانا',
    defaultDescription:
      'تشكيلة مميزة من ملابس الأطفال القطنية والأطقم العصرية وفساتين البنات من متجر مودانا بخامات ناعمة وأسعار مناسبة.',
    defaultKeywords: 'ملابس أطفال, أطقم أطفال, فساتين بناتي, ملابس أطفال قطنية, مودانا',
  },
  {
    slug: 'shoes',
    path: '/section/shoes',
    label: 'قسم الأحذية',
    mainSection: 'أحذية',
    subCategory: 'الكل',
    defaultTitle: 'أحذية عصرية ورياضية وكلاسيكية لجميع المقاسات – مودانا',
    defaultDescription:
      'اكتشف مجموعة مودانا من الأحذية النسائية والرجالية والرياضية وأحذية الأطفال بتصاميم مريحة وجودة عالية وتوصيل سريع.',
    defaultKeywords: 'أحذية, أحذية رياضية, أحذية نسائية, أحذية رجالية, أحذية أطفال, مودانا',
  },
  {
    slug: 'accessories',
    path: '/section/accessories',
    label: 'قسم الإكسسوارات',
    mainSection: 'إكسسوارات',
    subCategory: 'الكل',
    defaultTitle: 'إكسسوارات فاخرة | حقائب وساعات ونظارات – مودانا',
    defaultDescription:
      'أكمل إطلالتك مع أرقى الحقائب الجلدية والساعات الكلاسيكية والأوشحة والنظارات من متجر مودانا مع خيارات دفع وتوصيل مرنة.',
    defaultKeywords: 'إكسسوارات, حقائب يد, ساعات فاخرة, أوشحة, نظارات شمسية, مودانا',
  },
  {
    slug: 'bestsellers',
    path: '/section/bestsellers',
    label: 'الأكثر مبيعاً',
    mainSection: 'الأكثر مبيعاً',
    subCategory: 'الكل',
    defaultTitle: 'المنتجات الأكثر مبيعاً وطلباً في متجر مودانا',
    defaultDescription:
      'تعرّف على أكثر قطع الأزياء والأحذية والإكسسوارات مبيعاً وتفضيلاً لدى عملاء متجر مودانا واطلبها قبل نفاد الكمية.',
    defaultKeywords: 'الأكثر مبيعاً, أزياء رائجة, منتجات مطلوبة, مودانا للأزياء',
  },
  {
    slug: 'offers',
    path: '/section/offers',
    label: 'التخفيضات والعروض',
    mainSection: 'تخفيضات',
    subCategory: 'الكل',
    defaultTitle: 'عروض وتخفيضات مودانا | خصومات حصرية على الأزياء',
    defaultDescription:
      'استفد من أقوى التخفيضات والعروض الموسمية وكوبونات الخصم على الملابس والأحذية والإكسسوارات في متجر مودانا.',
    defaultKeywords: 'تخفيضات ملابس, عروض أزياء, خصومات مودانا, كوبون خصم ملابس',
  },
];

export const DEFAULT_SEO_GLOBAL: SeoGlobalConfig = {
  siteName: 'مودانا للأزياء',
  titleTemplate: '{title}',
  defaultDescription:
    'متجر مودانا للأزياء العصرية — تسوق الملابس النسائية والرجالية والأطفال والأحذية والإكسسوارات أونلاين مع توصيل سريع ودعم مباشر.',
  defaultKeywords: 'مودانا, متجر أزياء, ملابس, أحذية, إكسسوارات, تسوق إلكتروني',
  defaultOgImage: DEFAULT_OG_IMAGE,
  siteUrl: '',
  twitterHandle: '',
  allowIndexing: true,
  googleVerification: '',
  organizationPhone: '',
};

export function findSectionBySlug(slug: string): SeoSectionDefinition | undefined {
  return SEO_SECTIONS.find((s) => s.slug === slug);
}

export function findSectionByPath(pathname: string): SeoSectionDefinition | undefined {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return SEO_SECTIONS.find((s) => s.path === clean);
}

export function getPathForSelection(mainSection: StorefrontMainSection, subCategory = 'الكل'): string {
  if (mainSection === 'ملابس') {
    if (subCategory === 'نسائي') return '/section/women';
    if (subCategory === 'رجالي') return '/section/men';
    if (subCategory === 'أطفال') return '/section/kids';
    return '/section/clothing';
  }
  if (mainSection === 'أحذية') return '/section/shoes';
  if (mainSection === 'إكسسوارات') return '/section/accessories';
  if (mainSection === 'الأكثر مبيعاً') return '/section/bestsellers';
  if (mainSection === 'تخفيضات') return '/section/offers';
  return '/';
}

export function formatSeoTitle(rawTitle: string, template: string, siteName: string): string {
  const cleanTitle = rawTitle.trim() || siteName;
  const tpl = template.trim();
  if (!tpl || tpl === '{title}') return cleanTitle;
  if (tpl.includes('{title}')) {
    const formatted = tpl.replace(/\{title\}/g, cleanTitle).replace(/\{site\}/g, siteName);
    return formatted;
  }
  return cleanTitle;
}
