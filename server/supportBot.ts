import { db, getAppSettings } from './db.ts';

export interface AutoReplyResult {
  reply: string;
  escalateToHuman: boolean;
}

function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

function matchesAny(normalized: string, keywords: string[]): boolean {
  return keywords.some((kw) => normalized.includes(normalizeArabic(kw)));
}

export function buildWelcomeMessage(storeName: string): string {
  return `أهلاً بك في خدمة عملاء ${storeName}! أنا المساعد الآلي، يمكنني الإجابة فوراً عن أسعار التوصيل، سياسة الاستبدال والمرتجع، كوبونات الخصم، تتبع الطلبات، ونقاط الولاء. كما يمكنك التحويل إلى دردشة عادية مع موظف الدعم في أي وقت.`;
}

export function generateAutoReply(userMessage: string): AutoReplyResult {
  const settings = getAppSettings();
  const normalized = normalizeArabic(userMessage);

  // 1. Direct request to speak with a human support agent
  if (
    matchesAny(normalized, [
      'موظف',
      'بشري',
      'انسان',
      'دردشه عاديه',
      'محادثه عاديه',
      'خدمه العملاء',
      'تحدث مع شخص',
      'تحويل للدعم',
      'اريد الدعم',
      'شكوي',
      'مشكله كبيره',
      'اكلم حد',
      'agent',
      'human',
    ])
  ) {
    return {
      reply:
        'بكل سرور! قمت بتحويل محادثتك الآن من الرد الآلي إلى الدردشة المباشرة مع فريق الدعم. يرجى كتابة تفاصيل استفسارك وسيرد عليك أحد موظفينا في أقرب وقت.',
      escalateToHuman: true,
    };
  }

  // 2. Delivery fees & shipping zones
  if (
    matchesAny(normalized, [
      'توصيل',
      'شحن',
      'سائق',
      'التوصيل',
      'الشحن',
      'مجاني',
      'كم التوصيل',
      'سعر التوصيل',
      'تكلفه',
    ])
  ) {
    return {
      reply:
        `أسعار التوصيل في ${settings.storeName}:\n` +
        `• داخل المدينة: ${settings.deliveryFeeCity.toFixed(2)} ${settings.currency}\n` +
        `• الضواحي: ${settings.deliveryFeeSuburb.toFixed(2)} ${settings.currency}\n` +
        `• المحافظات: ${settings.deliveryFeeProvince.toFixed(2)} ${settings.currency}\n` +
        `كما يتوفر توصيل مجاني تلقائياً للطلبات التي تبلغ ${settings.freeDeliveryMinOrder.toFixed(2)} ${settings.currency} فأكثر.`,
      escalateToHuman: false,
    };
  }

  // 3. Returns & exchanges
  if (
    matchesAny(normalized, [
      'مرتجع',
      'استرجاع',
      'استبدال',
      'تبديل',
      'ارجاع',
      'رجع',
      'ترجيع',
      'غلط',
    ])
  ) {
    return {
      reply:
        `سياسة الاستبدال والاسترجاع لدينا:\n${settings.receiptFooter}\n` +
        `ندعم أيضاً المرتجع الجزئي (إرجاع قطعة أو أكثر من نفس الفاتورة مع احتساب المبلغ المسترد بدقة). إذا كان لديك طلب استبدال محدد، اضغط على «تحويل لدردشة عادية» لمساعدتك فوراً.`,
      escalateToHuman: false,
    };
  }

  // 4. Coupons & active discounts
  if (
    matchesAny(normalized, [
      'كوبون',
      'خصم',
      'كود',
      'تخفيض',
      'عروض',
      'عرض',
      'تنزيلات',
      'coupon',
    ])
  ) {
    const today = new Date().toISOString().split('T')[0];
    const activeCoupons = db
      .prepare(
        `SELECT code, discount_type, discount_value, min_order
         FROM coupons
         WHERE active = 1
           AND (expires_at = '' OR expires_at >= ?)
           AND (max_uses = 0 OR used_count < max_uses)
         ORDER BY id ASC
         LIMIT 3`
      )
      .all(today) as {
      code: string;
      discount_type: string;
      discount_value: number;
      min_order: number;
    }[];

    if (activeCoupons.length > 0) {
      const list = activeCoupons
        .map((c) => {
          const val =
            c.discount_type === 'percent'
              ? `${c.discount_value}%`
              : `${c.discount_value.toFixed(2)} ${settings.currency}`;
          const minNote =
            c.min_order > 0 ? ` (للطلبيات فوق ${c.min_order.toFixed(2)} ${settings.currency})` : '';
          return `• الكود ${c.code}: خصم ${val}${minNote}`;
        })
        .join('\n');
      return {
        reply: `تتوفر حالياً كوبونات الخصم التالية يمكنك تطبيقها في سلة المشتريات:\n${list}`,
        escalateToHuman: false,
      };
    }

    return {
      reply:
        'يمكنك تصفح قسم «العروض والتخفيضات» في واجهة المتجر للاطلاع على أحدث القطع المخفضة حالياً.',
      escalateToHuman: false,
    };
  }

  // 5. Order tracking
  if (matchesAny(normalized, ['تتبع', 'طلبي', 'طلب', 'وين الطلب', 'اين الطلب', 'ord-'])) {
    return {
      reply:
        'لتتبع حالة طلبك لحظياً، اضغط على زر «تتبع الطلب» في أعلى المتجر وأدخل رقم الطلب (مثال: ORD-501) مع رقم الهاتف المسجل بالطلب. وإذا واجهت أي مشكلة في التوصيل يمكنك التحويل للدردشة المباشرة مع فريقنا.',
      escalateToHuman: false,
    };
  }

  // 6. Loyalty points
  if (matchesAny(normalized, ['نقاط', 'ولاء', 'مكافا', 'رصيد'])) {
    return {
      reply:
        `في برنامج الولاء من ${settings.storeName}، تكسب ${settings.loyaltyPointsPerCurrency} نقطة مقابل كل 1 ${settings.currency} من مشترياتك، وتساوي كل نقطة ${settings.loyaltyRedeemRate.toFixed(2)} ${settings.currency} عند استبدالها كخصم على فواتيرك القادمة.`,
      escalateToHuman: false,
    };
  }

  // 7. Sizes & products
  if (
    matchesAny(normalized, [
      'مقاس',
      'قياس',
      'فساتين',
      'فستان',
      'رجالي',
      'نسائي',
      'اطفال',
      'احذيه',
      'اكسسوارات',
      'متوفر',
      'سعر',
    ])
  ) {
    return {
      reply:
        'تتوفر لدينا أقسام النسائي، الرجالي، الأطفال، الأحذية، والإكسسوارات بمقاسات متعددة (S إلى XXL ومقاسات الأحذية 37–43). يمكنك فتح «دليل المقاسات» من الشريط العلوي لاختيار المقاس الأنسب، أو التحويل لدردشة مباشرة للاستفسار عن قطعة محددة.',
      escalateToHuman: false,
    };
  }

  // 8. Payment methods & store hours
  if (matchesAny(normalized, ['دفع', 'كاش', 'بطاقه', 'تحويل', 'دوام', 'مواعيد', 'ساعات'])) {
    return {
      reply:
        'طرق الدفع المتاحة لدينا: الدفع نقداً عند الاستلام، البطاقة البنكية، أو التحويل البنكي. فريقنا يستقبل طلبات الموقع على مدار الساعة ويتم تجهيزها وشحنها خلال ساعات العمل اليومية.',
      escalateToHuman: false,
    };
  }

  // 9. Greeting
  if (matchesAny(normalized, ['مرحبا', 'السلام', 'اهلا', 'هلا', 'صباح', 'مساء', 'hello', 'hi'])) {
    return {
      reply:
        `مرحباً بك في ${settings.storeName}! كيف يمكنني مساعدتك اليوم؟ يمكنك السؤال عن التوصيل، الكوبونات، تتبع الطلب، المقاسات، أو الاستبدال، كما يمكنك الضغط على «تحويل لدردشة عادية» للتحدث مع أحد موظفي الدعم.`,
      escalateToHuman: false,
    };
  }

  // Default fallback
  return {
    reply:
      'شكراً لتواصلك معنا! لم أتعرف بدقة على استفسارك في وضع الرد الآلي. يمكنك اختيار أحد الأسئلة السريعة أدناه، أو الضغط على زر «تحويل لدردشة عادية» في الأعلى ليقوم أحد موظفي الدعم بالرد عليك شخصياً.',
    escalateToHuman: false,
  };
}
