export type StaffRole = 'مدير النظام' | 'كاشير ومبيعات' | 'مسؤول مخزن وتوصيل';

export const ALL_PERMISSION_KEYS = [
  'pos.sell',
  'pos.discount',
  'invoices.view',
  'invoices.return',
  'invoices.delete',
  'inventory.view',
  'inventory.manage',
  'inventory.delete',
  'orders.view',
  'orders.manage',
  'customers.view',
  'customers.manage',
  'coupons.manage',
  'support.manage',
  'reports.financial',
  'reports.demand',
  'accounting.view',
  'accounting.manage',
  'users.manage',
  'settings.manage',
] as const;

export type PermissionKey = (typeof ALL_PERMISSION_KEYS)[number];

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  sensitive?: boolean;
}

export interface PermissionGroup {
  id: string;
  title: string;
  subtitle: string;
  items: PermissionDefinition[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'pos_invoices',
    title: 'نقطة البيع والفواتير',
    subtitle: 'التحكم في البيع والخصومات والمرتجعات وحذف الفواتير',
    items: [
      {
        key: 'pos.sell',
        label: 'إتمام المبيعات (نقطة البيع)',
        description: 'استخدام الكاشير وإصدار فواتير بيع جديدة',
      },
      {
        key: 'pos.discount',
        label: 'تطبيق خصم يدوي على السلة',
        description: 'منح خصم نسبة مئوية أو مبلغ ثابت أثناء البيع',
        sensitive: true,
      },
      {
        key: 'invoices.view',
        label: 'عرض وطباعة سجل الفواتير',
        description: 'تصفح الفواتير وطباعتها وتصديرها PDF / CSV',
      },
      {
        key: 'invoices.return',
        label: 'تنفيذ المرتجعات (جزئي / كلي)',
        description: 'إرجاع القطع للمخزون ورد قيمتها للعملاء',
        sensitive: true,
      },
      {
        key: 'invoices.delete',
        label: 'حذف الفواتير نهائياً',
        description: 'حذف فاتورة من السجل وإعادة كمياتها للمخزون',
        sensitive: true,
      },
    ],
  },
  {
    id: 'inventory',
    title: 'المخزون والمنتجات',
    subtitle: 'صلاحيات موظفي المخازن وإدارة الأصناف والأسعار',
    items: [
      {
        key: 'inventory.view',
        label: 'عرض المنتجات والمخزون',
        description: 'الاطلاع على الكميات والأكواد وتنبيهات النفاد',
      },
      {
        key: 'inventory.manage',
        label: 'إضافة وتعديل وتزويد المخزون',
        description: 'إضافة منتجات جديدة وتحديث الأسعار والكميات والصور',
      },
      {
        key: 'inventory.delete',
        label: 'حذف المنتجات نهائياً',
        description: 'إزالة صنف بالكامل من قاعدة بيانات المخزون',
        sensitive: true,
      },
    ],
  },
  {
    id: 'orders_crm',
    title: 'الطلبات والتوصيل والعملاء',
    subtitle: 'متابعة طلبات المتجر والسائقين والكوبونات والدعم',
    items: [
      {
        key: 'orders.view',
        label: 'عرض طلبات المتجر والتوصيل',
        description: 'الاطلاع على طلبات الزبائن وحالة السائقين',
      },
      {
        key: 'orders.manage',
        label: 'إدارة الطلبات والسائقين والتوصيل',
        description: 'تحديث حالات الطلبات وتعيين السائقين وتعديل أجور التوصيل',
      },
      {
        key: 'customers.view',
        label: 'عرض دليل العملاء والولاء',
        description: 'استعراض بيانات العملاء ورصيد نقاط الولاء',
      },
      {
        key: 'customers.manage',
        label: 'تعديل العملاء ونقاط الولاء',
        description: 'إضافة وتعديل وحذف العملاء وتعديل رصيد نقاطهم',
      },
      {
        key: 'coupons.manage',
        label: 'إدارة كوبونات الخصم',
        description: 'إنشاء وتعديل وتفعيل أو حذف كوبونات المتجر',
      },
      {
        key: 'support.manage',
        label: 'إدارة الدعم والمحادثات',
        description: 'الرد على رسائل العملاء والتحويل من الرد الآلي للبشري',
      },
    ],
  },
  {
    id: 'finance_reports',
    title: 'التقارير المالية والمحاسبة',
    subtitle: 'تقييد الوصول للأرباح والإيرادات ورصيد الخزينة',
    items: [
      {
        key: 'reports.financial',
        label: 'الوصول للتقارير المالية والأرباح',
        description: 'عرض المبيعات والأرباح الصافية والرسوم المالية ورصيد الخزينة',
        sensitive: true,
      },
      {
        key: 'reports.demand',
        label: 'تقرير المشاهدات والبحث (إدارة المخزون)',
        description: 'متابعة أكثر المنتجات طلباً وبحثاً لتحديد أولويات التزويد',
      },
      {
        key: 'accounting.view',
        label: 'عرض القيود المحاسبية والخزينة',
        description: 'الاطلاع على سجل الواردات والمصروفات وتدفق الخزينة',
        sensitive: true,
      },
      {
        key: 'accounting.manage',
        label: 'إضافة قيود ومصروفات محاسبية',
        description: 'تسجيل إيرادات أو مصروفات يدوية في السجل المحاسبي',
        sensitive: true,
      },
    ],
  },
  {
    id: 'administration',
    title: 'إدارة النظام والصلاحيات',
    subtitle: 'صلاحيات إدارية عليا لحسابات الموظفين وقاعدة البيانات',
    items: [
      {
        key: 'users.manage',
        label: 'إدارة الموظفين والصلاحيات',
        description: 'إنشاء الحسابات الفرعية وتعديل الصلاحيات وتعطيل الحسابات',
        sensitive: true,
      },
      {
        key: 'settings.manage',
        label: 'إعدادات المتجر وقاعدة البيانات',
        description: 'تعديل الإعدادات العامة وتصدير واستيراد قاعدة SQLite',
        sensitive: true,
      },
    ],
  },
];

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, PermissionKey[]> = {
  'مدير النظام': [...ALL_PERMISSION_KEYS],
  'كاشير ومبيعات': [
    'pos.sell',
    'pos.discount',
    'invoices.view',
    'invoices.return',
    'inventory.view',
    'customers.view',
    'customers.manage',
    'support.manage',
  ],
  'مسؤول مخزن وتوصيل': [
    'inventory.view',
    'inventory.manage',
    'orders.view',
    'orders.manage',
    'reports.demand',
  ],
};

const PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);

export function isValidPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_SET.has(value);
}

export function getDefaultPermissionsForRole(role: string): PermissionKey[] {
  if (role === 'مدير النظام') return [...ALL_PERMISSION_KEYS];
  if (role === 'كاشير ومبيعات') return [...ROLE_DEFAULT_PERMISSIONS['كاشير ومبيعات']];
  if (role === 'مسؤول مخزن وتوصيل') return [...ROLE_DEFAULT_PERMISSIONS['مسؤول مخزن وتوصيل']];
  return ['inventory.view'];
}

export function sanitizePermissions(input: unknown, role: string): PermissionKey[] {
  if (role === 'مدير النظام') {
    return [...ALL_PERMISSION_KEYS];
  }
  if (!Array.isArray(input)) {
    return getDefaultPermissionsForRole(role);
  }
  const unique = new Set<PermissionKey>();
  for (const item of input) {
    if (typeof item === 'string' && isValidPermissionKey(item)) {
      unique.add(item);
    }
  }
  return Array.from(unique);
}

export function parsePermissionsJson(raw: unknown, role: string): PermissionKey[] {
  if (role === 'مدير النظام') {
    return [...ALL_PERMISSION_KEYS];
  }
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return getDefaultPermissionsForRole(role);
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return getDefaultPermissionsForRole(role);
    }
    return sanitizePermissions(parsed, role);
  } catch {
    return getDefaultPermissionsForRole(role);
  }
}

export function userHasPermission(
  user: { role: string; permissions?: PermissionKey[] } | null | undefined,
  permission: PermissionKey
): boolean {
  if (!user) return false;
  if (user.role === 'مدير النظام') return true;
  const perms = user.permissions ?? getDefaultPermissionsForRole(user.role);
  return perms.includes(permission);
}

export function userHasAnyPermission(
  user: { role: string; permissions?: PermissionKey[] } | null | undefined,
  permissions: PermissionKey[]
): boolean {
  if (!user) return false;
  if (user.role === 'مدير النظام') return true;
  return permissions.some((p) => userHasPermission(user, p));
}
