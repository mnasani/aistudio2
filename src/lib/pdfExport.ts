import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { BRAND_LOGO_SRC } from '../components/common/BrandLogo';
import type { AppSettings, Invoice } from '../types';

type StyleMap = Partial<CSSStyleDeclaration>;
type ChildNodeInput = HTMLElement | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: StyleMap = {},
  children: ChildNodeInput[] = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string') {
      node.appendChild(document.createTextNode(child));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function waitForImages(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 2500);
        })
    )
  ).then(() => undefined);
}

async function prepareFonts(): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading failures
    }
  }
}

function createOffscreenHost(widthPx: number): HTMLElement {
  const host = el('div', {
    position: 'fixed',
    top: '0',
    left: '-10000px',
    width: `${widthPx}px`,
    backgroundColor: '#ffffff',
    color: '#0f172a',
    fontFamily: '"Cairo", ui-sans-serif, system-ui, sans-serif',
    direction: 'rtl',
    textAlign: 'right',
    zIndex: '-1',
    pointerEvents: 'none',
    boxSizing: 'border-box',
  });
  host.setAttribute('dir', 'rtl');
  host.setAttribute('lang', 'ar');
  document.body.appendChild(host);
  return host;
}

function createBrandBadge(storeName: string, subtitle: string): HTMLElement {
  const logo = document.createElement('img');
  logo.src = BRAND_LOGO_SRC;
  logo.alt = storeName;
  logo.crossOrigin = 'anonymous';
  Object.assign(logo.style, {
    width: '44px',
    height: '44px',
    borderRadius: '12px',
    objectFit: 'contain',
    display: 'block',
    flexShrink: '0',
  });

  return el(
    'div',
    {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
    },
    [
      logo,
      el('div', {}, [
        el(
          'div',
          {
            fontSize: '22px',
            fontWeight: '800',
            color: '#13111c',
            lineHeight: '1.2',
          },
          [storeName]
        ),
        el(
          'div',
          {
            fontSize: '12px',
            fontWeight: '600',
            color: '#64748b',
            marginTop: '2px',
          },
          [subtitle]
        ),
      ]),
    ]
  );
}

function getStatusColor(status: Invoice['status']): string {
  if (status === 'مسترجعة') return '#e11d48';
  if (status === 'مسترجعة جزئياً') return '#b45309';
  return '#047857';
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Exports a single invoice to a crisp Arabic RTL A4 PDF file.
 */
export async function exportSingleInvoicePdf(invoice: Invoice, settings: AppSettings): Promise<void> {
  await prepareFonts();

  const returnedAmount = Number(invoice.returnedAmount ?? 0);
  const netPaid = Number(Math.max(0, invoice.total - returnedAmount).toFixed(2));
  const hasReturns = returnedAmount > 0 || invoice.status !== 'مكتملة';

  const pageWidthPx = 794;
  const host = createOffscreenHost(pageWidthPx);

  try {
    const statusText =
      invoice.status === 'مسترجعة'
        ? 'فاتورة مسترجعة بالكامل'
        : invoice.status === 'مسترجعة جزئياً'
          ? 'فاتورة مسترجعة جزئياً'
          : 'فاتورة مكتملة';

    const header = el(
      'div',
      {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: '18px',
        borderBottom: '2px solid #e2e8f0',
      },
      [
        createBrandBadge(settings.storeName, 'فاتورة مبيعات ضريبية مبسطة'),
        el('div', { textAlign: 'left' }, [
          el(
            'div',
            {
              fontSize: '15px',
              fontWeight: '800',
              fontFamily: '"IBM Plex Mono", monospace',
              color: '#13111c',
            },
            [invoice.id]
          ),
          el(
            'div',
            {
              fontSize: '12px',
              fontWeight: '700',
              color: getStatusColor(invoice.status),
              marginTop: '4px',
            },
            [statusText]
          ),
        ]),
      ]
    );

    const metaPairs: [string, string][] = [
      ['التاريخ والوقت', invoice.date],
      ['العميل', invoice.customer],
      ['طريقة الدفع', invoice.paymentMethod],
      ['المحاسب', invoice.cashierName || 'النظام'],
    ];

    const metaGrid = el(
      'div',
      {
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: '10px 24px',
        backgroundColor: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        padding: '14px 18px',
        marginTop: '18px',
        fontSize: '12px',
      },
      metaPairs.map(([label, value]) =>
        el('div', { display: 'flex', justifyContent: 'space-between', gap: '8px' }, [
          el('span', { color: '#64748b', fontWeight: '600' }, [`${label}:`]),
          el('span', { color: '#0f172a', fontWeight: '700' }, [value]),
        ])
      )
    );

    const thStyle: StyleMap = {
      padding: '10px 12px',
      fontSize: '12px',
      fontWeight: '700',
      color: '#475569',
      backgroundColor: '#f1f5f9',
      borderBottom: '1px solid #cbd5e1',
      textAlign: 'right',
    };

    const tableHead = el('thead', {}, [
      el('tr', {}, [
        el('th', { ...thStyle, width: '36px', textAlign: 'center' }, ['#']),
        el('th', thStyle, ['الصنف والتفاصيل']),
        el('th', { ...thStyle, textAlign: 'center', width: '80px' }, ['الكمية']),
        el('th', { ...thStyle, textAlign: 'left', width: '110px' }, ['سعر القطعة']),
        el('th', { ...thStyle, textAlign: 'left', width: '120px' }, ['الإجمالي']),
      ]),
    ]);

    const tableBody = el(
      'tbody',
      {},
      invoice.items.map((item, index) => {
        const retQty = item.returnedQty ?? 0;
        const tdBase: StyleMap = {
          padding: '11px 12px',
          fontSize: '12px',
          borderBottom: '1px solid #e2e8f0',
          verticalAlign: 'top',
        };
        return el('tr', {}, [
          el(
            'td',
            { ...tdBase, textAlign: 'center', color: '#64748b', fontFamily: '"IBM Plex Mono", monospace' },
            [String(index + 1)]
          ),
          el('td', tdBase, [
            el('div', { fontWeight: '700', color: '#0f172a', fontSize: '13px' }, [item.name]),
            el('div', { fontSize: '11px', color: '#64748b', marginTop: '2px' }, [
              `${item.code} · المقاس: ${item.size} · اللون: ${item.color}`,
            ]),
            retQty > 0 &&
              el('div', { fontSize: '11px', color: '#e11d48', fontWeight: '700', marginTop: '3px' }, [
                `تم استرجاع ${retQty} من أصل ${item.qty}`,
              ]),
          ]),
          el(
            'td',
            {
              ...tdBase,
              textAlign: 'center',
              fontWeight: '700',
              fontFamily: '"IBM Plex Mono", monospace',
              color: '#0f172a',
            },
            [String(item.qty)]
          ),
          el(
            'td',
            {
              ...tdBase,
              textAlign: 'left',
              fontFamily: '"IBM Plex Mono", monospace',
              color: '#334155',
            },
            [`${item.price.toFixed(2)} ${settings.currency}`]
          ),
          el(
            'td',
            {
              ...tdBase,
              textAlign: 'left',
              fontWeight: '700',
              fontFamily: '"IBM Plex Mono", monospace',
              color: '#0f172a',
            },
            [`${(item.price * item.qty).toFixed(2)} ${settings.currency}`]
          ),
        ]);
      })
    );

    const itemsTable = el(
      'table',
      {
        width: '100%',
        borderCollapse: 'collapse',
        marginTop: '18px',
        border: '1px solid #e2e8f0',
      },
      [tableHead, tableBody]
    );

    const summaryRows: HTMLElement[] = [
      el('div', { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#475569' }, [
        el('span', {}, ['المجموع الفرعي:']),
        el('span', { fontFamily: '"IBM Plex Mono", monospace', fontWeight: '600' }, [
          `${invoice.subtotal.toFixed(2)} ${settings.currency}`,
        ]),
      ]),
    ];

    if (invoice.discount > 0) {
      summaryRows.push(
        el('div', { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#e11d48' }, [
          el('span', {}, [`الخصم${invoice.couponCode ? ` (كوبون ${invoice.couponCode})` : ''}:`]),
          el('span', { fontFamily: '"IBM Plex Mono", monospace', fontWeight: '700' }, [
            `-${invoice.discount.toFixed(2)} ${settings.currency}`,
          ]),
        ])
      );
    }

    if ((invoice.loyaltyPointsUsed || 0) > 0) {
      summaryRows.push(
        el('div', { display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#b45309' }, [
          el('span', {}, ['نقاط ولاء مستبدلة:']),
          el('span', { fontWeight: '700' }, [`${invoice.loyaltyPointsUsed} نقطة`]),
        ])
      );
    }

    if ((invoice.loyaltyPointsEarned || 0) > 0) {
      summaryRows.push(
        el('div', { display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#047857' }, [
          el('span', {}, ['نقاط ولاء مكتسبة:']),
          el('span', { fontWeight: '700' }, [`+${invoice.loyaltyPointsEarned} نقطة`]),
        ])
      );
    }

    summaryRows.push(
      el(
        'div',
        {
          display: 'flex',
          justifyContent: 'space-between',
          paddingTop: '10px',
          marginTop: '4px',
          borderTop: '1px solid #cbd5e1',
          fontSize: hasReturns ? '13px' : '16px',
          fontWeight: '800',
          color: '#0f172a',
        },
        [
          el('span', {}, ['الإجمالي المدفوع:']),
          el('span', { fontFamily: '"IBM Plex Mono", monospace' }, [
            `${invoice.total.toFixed(2)} ${settings.currency}`,
          ]),
        ]
      )
    );

    if (hasReturns) {
      summaryRows.push(
        el(
          'div',
          {
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '13px',
            fontWeight: '700',
            color: '#e11d48',
          },
          [
            el('span', {}, ['إجمالي المرتجعات:']),
            el('span', { fontFamily: '"IBM Plex Mono", monospace' }, [
              `-${returnedAmount.toFixed(2)} ${settings.currency}`,
            ]),
          ]
        )
      );
      summaryRows.push(
        el(
          'div',
          {
            display: 'flex',
            justifyContent: 'space-between',
            paddingTop: '10px',
            marginTop: '4px',
            borderTop: '1px solid #cbd5e1',
            fontSize: '16px',
            fontWeight: '800',
            color: '#047857',
          },
          [
            el('span', {}, ['صافي الفاتورة بعد المرتجع:']),
            el('span', { fontFamily: '"IBM Plex Mono", monospace' }, [
              `${netPaid.toFixed(2)} ${settings.currency}`,
            ]),
          ]
        )
      );
    }

    const totalsWrap = el(
      'div',
      {
        display: 'flex',
        justifyContent: 'flex-end',
        marginTop: '18px',
      },
      [
        el(
          'div',
          {
            width: '340px',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          },
          summaryRows
        ),
      ]
    );

    const returnsSection =
      (invoice.returns?.length ?? 0) > 0
        ? el(
            'div',
            {
              marginTop: '20px',
              paddingTop: '16px',
              borderTop: '1px dashed #cbd5e1',
            },
            [
              el(
                'div',
                {
                  fontSize: '13px',
                  fontWeight: '800',
                  color: '#0f172a',
                  marginBottom: '10px',
                },
                ['سجل عمليات المرتجع على هذه الفاتورة']
              ),
              ...(invoice.returns || []).map((ret) =>
                el(
                  'div',
                  {
                    backgroundColor: '#fff1f2',
                    border: '1px solid #fecdd3',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    marginBottom: '8px',
                    fontSize: '12px',
                  },
                  [
                    el('div', { display: 'flex', justifyContent: 'space-between', fontWeight: '700' }, [
                      el('span', { color: '#0f172a' }, [
                        `${ret.id} · ${ret.date}${ret.processedBy ? ` · بواسطة: ${ret.processedBy}` : ''}`,
                      ]),
                      el(
                        'span',
                        { color: '#e11d48', fontFamily: '"IBM Plex Mono", monospace' },
                        [`-${ret.amount.toFixed(2)} ${settings.currency}`]
                      ),
                    ]),
                    el('div', { color: '#334155', marginTop: '4px' }, [
                      ret.items.map((it) => `${it.name} (${it.size} / ${it.color}) ×${it.qty}`).join('، '),
                    ]),
                    ret.reason
                      ? el('div', { color: '#64748b', marginTop: '3px', fontSize: '11px' }, [`السبب: ${ret.reason}`])
                      : null,
                  ]
                )
              ),
            ]
          )
        : null;

    const footer = el(
      'div',
      {
        marginTop: '28px',
        paddingTop: '14px',
        borderTop: '1px dashed #cbd5e1',
        textAlign: 'center',
        fontSize: '11px',
        color: '#64748b',
        lineHeight: '1.7',
      },
      [
        el('div', { fontWeight: '700', color: '#334155', fontSize: '12px' }, [
          `شكراً لتسوقكم من ${settings.storeName}`,
        ]),
        el('div', {}, [settings.receiptFooter]),
      ]
    );

    const sheet = el(
      'div',
      {
        padding: '32px 36px',
        backgroundColor: '#ffffff',
        boxSizing: 'border-box',
      },
      [header, metaGrid, itemsTable, totalsWrap, returnsSection, footer]
    );

    host.appendChild(sheet);
    await waitForImages(host);

    const canvas = await html2canvas(sheet, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    });

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 8;
    const printableW = pageW - margin * 2;
    const printableH = pageH - margin * 2;

    const imgW = printableW;
    const imgH = (canvas.height * imgW) / canvas.width;

    if (imgH <= printableH) {
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', margin, margin, imgW, imgH, undefined, 'FAST');
    } else {
      // Slice canvas cleanly across A4 portrait pages if unusually tall
      const sliceHeightPx = Math.floor((printableH * canvas.width) / imgW);
      let offsetY = 0;
      let pageIndex = 0;
      while (offsetY < canvas.height) {
        if (pageIndex > 0) doc.addPage();
        const currentSliceH = Math.min(sliceHeightPx, canvas.height - offsetY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = currentSliceH;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(canvas, 0, offsetY, canvas.width, currentSliceH, 0, 0, canvas.width, currentSliceH);
          const sliceImgH = (currentSliceH * imgW) / canvas.width;
          doc.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', margin, margin, imgW, sliceImgH, undefined, 'FAST');
        }
        offsetY += currentSliceH;
        pageIndex += 1;
      }
    }

    doc.save(`modana_invoice_${sanitizeFilePart(invoice.id)}.pdf`);
  } finally {
    host.remove();
  }
}

export interface InvoicesReportFilterMeta {
  statusFilter: string;
  dateFilter: string;
  searchQuery: string;
}

/**
 * Exports a filtered list of invoices to a paginated Arabic RTL A4 Landscape PDF report.
 * Renders page-by-page so table rows are never sliced across page breaks.
 */
export async function exportInvoicesReportPdf(
  invoices: Invoice[],
  settings: AppSettings,
  filterMeta?: InvoicesReportFilterMeta
): Promise<void> {
  if (invoices.length === 0) return;
  await prepareFonts();

  let originalTotal = 0;
  let totalRefunded = 0;
  let netTotal = 0;
  let partialCount = 0;
  let fullCount = 0;

  for (const inv of invoices) {
    const refunded = Number(inv.returnedAmount ?? 0);
    originalTotal += inv.total;
    totalRefunded += refunded;
    netTotal += Math.max(0, inv.total - refunded);
    if (inv.status === 'مسترجعة جزئياً') partialCount += 1;
    if (inv.status === 'مسترجعة') fullCount += 1;
  }

  const filterLabels: string[] = [];
  if (filterMeta?.statusFilter && filterMeta.statusFilter !== 'الكل') {
    filterLabels.push(`الحالة: ${filterMeta.statusFilter}`);
  }
  if (filterMeta?.dateFilter) {
    filterLabels.push(`التاريخ: ${filterMeta.dateFilter}`);
  }
  if (filterMeta?.searchQuery?.trim()) {
    filterLabels.push(`بحث: "${filterMeta.searchQuery.trim()}"`);
  }
  const filterSubtitle =
    filterLabels.length > 0 ? `الفلتر المطبق: ${filterLabels.join(' · ')}` : 'جميع الفواتير المسجلة';

  // Split invoices cleanly into pages so rows never split mid-row
  const FIRST_PAGE_ROWS = 13;
  const NEXT_PAGE_ROWS = 17;
  const pages: Invoice[][] = [];
  if (invoices.length <= FIRST_PAGE_ROWS) {
    pages.push(invoices);
  } else {
    pages.push(invoices.slice(0, FIRST_PAGE_ROWS));
    for (let i = FIRST_PAGE_ROWS; i < invoices.length; i += NEXT_PAGE_ROWS) {
      pages.push(invoices.slice(i, i + NEXT_PAGE_ROWS));
    }
  }

  const exportedAt = new Date().toLocaleString('ar-EG');
  const pageWidthPx = 1122; // A4 landscape proportions
  const host = createOffscreenHost(pageWidthPx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 7;
  const printableW = pageW - margin * 2;
  const printableH = pageH - margin * 2;

  try {
    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      host.textContent = '';
      const batch = pages[pageIdx];
      const isFirst = pageIdx === 0;

      const header = el(
        'div',
        {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: '12px',
          borderBottom: '2px solid #e2e8f0',
        },
        [
          createBrandBadge(settings.storeName, 'تقرير سجل الفواتير والمرتجعات'),
          el('div', { textAlign: 'left', fontSize: '11px', color: '#64748b', lineHeight: '1.6' }, [
            el('div', { fontWeight: '700', color: '#0f172a', fontSize: '12px' }, [filterSubtitle]),
            el('div', {}, [`تاريخ التصدير: ${exportedAt}`]),
          ]),
        ]
      );

      const kpiStrip = isFirst
        ? el(
            'div',
            {
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: '12px',
              marginTop: '14px',
            },
            [
              {
                label: 'عدد الفواتير',
                value: `${invoices.length} فاتورة`,
                sub: `${partialCount} جزئي · ${fullCount} كلي`,
                color: '#0f172a',
              },
              {
                label: 'إجمالي الفواتير الأصلي',
                value: `${originalTotal.toFixed(2)} ${settings.currency}`,
                sub: 'قبل المرتجعات',
                color: '#334155',
              },
              {
                label: 'إجمالي المرتجعات',
                value: `${totalRefunded.toFixed(2)} ${settings.currency}`,
                sub: 'مبالغ مستردة',
                color: '#e11d48',
              },
              {
                label: 'صافي المبيعات',
                value: `${netTotal.toFixed(2)} ${settings.currency}`,
                sub: 'بعد خصم المرتجعات',
                color: '#047857',
              },
            ].map((card) =>
              el(
                'div',
                {
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '10px 14px',
                },
                [
                  el('div', { fontSize: '11px', color: '#64748b', fontWeight: '600' }, [card.label]),
                  el(
                    'div',
                    {
                      fontSize: '16px',
                      fontWeight: '800',
                      color: card.color,
                      marginTop: '4px',
                      fontFamily: '"IBM Plex Mono", "Cairo", sans-serif',
                    },
                    [card.value]
                  ),
                  el('div', { fontSize: '10px', color: '#94a3b8', marginTop: '2px' }, [card.sub]),
                ]
              )
            )
          )
        : null;

      const thStyle: StyleMap = {
        padding: '9px 10px',
        fontSize: '11px',
        fontWeight: '700',
        color: '#475569',
        backgroundColor: '#f1f5f9',
        borderBottom: '1px solid #cbd5e1',
        textAlign: 'right',
        whiteSpace: 'nowrap',
      };

      const thead = el('thead', {}, [
        el('tr', {}, [
          el('th', thStyle, ['رقم الفاتورة']),
          el('th', thStyle, ['التاريخ والوقت']),
          el('th', thStyle, ['العميل']),
          el('th', { ...thStyle, textAlign: 'center' }, ['القطع']),
          el('th', thStyle, ['الدفع']),
          el('th', thStyle, ['الحالة']),
          el('th', { ...thStyle, textAlign: 'left' }, ['الإجمالي']),
          el('th', { ...thStyle, textAlign: 'left' }, ['المسترد']),
          el('th', { ...thStyle, textAlign: 'left' }, ['الصافي']),
        ]),
      ]);

      const tbody = el(
        'tbody',
        {},
        batch.map((inv, rowIndex) => {
          const totalItems = inv.items.reduce((s, it) => s + it.qty, 0);
          const retItems = inv.items.reduce((s, it) => s + (it.returnedQty ?? 0), 0);
          const refunded = Number(inv.returnedAmount ?? 0);
          const net = Number(Math.max(0, inv.total - refunded).toFixed(2));

          const tdStyle: StyleMap = {
            padding: '8px 10px',
            fontSize: '11px',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: rowIndex % 2 === 1 ? '#fafafa' : '#ffffff',
            color: '#0f172a',
          };

          return el('tr', {}, [
            el(
              'td',
              { ...tdStyle, fontFamily: '"IBM Plex Mono", monospace', fontWeight: '700', whiteSpace: 'nowrap' },
              [inv.id]
            ),
            el('td', { ...tdStyle, color: '#475569', whiteSpace: 'nowrap' }, [inv.date]),
            el('td', { ...tdStyle, fontWeight: '700' }, [inv.customer]),
            el('td', { ...tdStyle, textAlign: 'center', fontFamily: '"IBM Plex Mono", monospace' }, [
              retItems > 0 ? `${Math.max(0, totalItems - retItems)} / ${totalItems}` : String(totalItems),
            ]),
            el('td', { ...tdStyle, color: '#475569', whiteSpace: 'nowrap' }, [inv.paymentMethod]),
            el(
              'td',
              { ...tdStyle, fontWeight: '700', color: getStatusColor(inv.status), whiteSpace: 'nowrap' },
              [inv.status]
            ),
            el(
              'td',
              { ...tdStyle, textAlign: 'left', fontFamily: '"IBM Plex Mono", monospace', whiteSpace: 'nowrap' },
              [`${inv.total.toFixed(2)} ${settings.currency}`]
            ),
            el(
              'td',
              {
                ...tdStyle,
                textAlign: 'left',
                fontFamily: '"IBM Plex Mono", monospace',
                color: refunded > 0 ? '#e11d48' : '#94a3b8',
                fontWeight: refunded > 0 ? '700' : '400',
                whiteSpace: 'nowrap',
              },
              [refunded > 0 ? `-${refunded.toFixed(2)} ${settings.currency}` : '0.00']
            ),
            el(
              'td',
              {
                ...tdStyle,
                textAlign: 'left',
                fontFamily: '"IBM Plex Mono", monospace',
                fontWeight: '800',
                color: inv.status === 'مسترجعة' ? '#94a3b8' : '#0f172a',
                whiteSpace: 'nowrap',
              },
              [`${net.toFixed(2)} ${settings.currency}`]
            ),
          ]);
        })
      );

      const table = el(
        'table',
        {
          width: '100%',
          borderCollapse: 'collapse',
          marginTop: '14px',
          border: '1px solid #e2e8f0',
        },
        [thead, tbody]
      );

      const footer = el(
        'div',
        {
          marginTop: '16px',
          paddingTop: '10px',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '11px',
          color: '#64748b',
        },
        [
          el('span', {}, [`${settings.storeName} — تقرير الفواتير والمرتجعات`]),
          el('span', { fontWeight: '700', color: '#334155' }, [`صفحة ${pageIdx + 1} من ${pages.length}`]),
        ]
      );

      const sheet = el(
        'div',
        {
          padding: '24px 28px',
          backgroundColor: '#ffffff',
          boxSizing: 'border-box',
        },
        [header, kpiStrip, table, footer]
      );

      host.appendChild(sheet);
      await waitForImages(host);

      const canvas = await html2canvas(sheet, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });

      if (pageIdx > 0) doc.addPage();
      const ratio = Math.min(printableW / canvas.width, printableH / canvas.height);
      const drawW = canvas.width * ratio;
      const drawH = canvas.height * ratio;
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', margin, margin, drawW, drawH, undefined, 'FAST');
    }

    const today = new Date().toISOString().split('T')[0];
    doc.save(`modana_invoices_${today}.pdf`);
  } finally {
    host.remove();
  }
}
