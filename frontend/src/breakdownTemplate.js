export const LEGACY_BREAKDOWN_TEMPLATES = [
  'DESGLOSE DE TU CUENTA:\n\n{items}\n\nTOTAL TIENDA: ${total}\n\nPara poder pasar a caja ocupo la confirmacion de tu pago 💳 🤗\n\nTe lo puedo asegurar por 10 minutos en lo que haces transferencia.💕',
  'DESGLOSE DE TU CUENTA:\n\n{items}\n{balance_line}\n\n*TOTAL TIENDA: ${total}*\n\nPara poder pasar a caja ocupo la confirmacion de tu pago 💳 🤗\n\nTe lo puedo asegurar por 10 minutos en lo que haces transferencia.💕',
];

export const DEFAULT_BREAKDOWN_TEMPLATE =
  'DESGLOSE DE TU CUENTA:\n\n{items}\n{balance_line}\n\n*{total_label}: ${total}*\n\nPara poder pasar a caja ocupo la confirmacion de tu pago 💳 🤗\n\nTe lo puedo asegurar por 10 minutos en lo que haces transferencia.💕';

const AMOUNT_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const toNumber = (value, fallback = 0) => {
  const num = parseFloat(value);
  return Number.isFinite(num) ? num : fallback;
};

export function getBreakdownBaseAmount(product) {
  const charged = toNumber(product && product.charged_price, Number.NaN);
  if (Number.isFinite(charged)) return charged;
  const real = toNumber(product && product.real_price, Number.NaN);
  return Number.isFinite(real) ? real : 0;
}

export function formatBreakdownPercent(value) {
  const num = toNumber(value, Number.NaN);
  return Number.isFinite(num) ? `${num}` : '';
}

export function isBreakdownTemplateTruthy(value) {
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) > 1e-9;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.length > 0;
  return !!String(value || '').trim();
}

export function renderBreakdownTemplate(template, values = {}, conditions = {}) {
  let out = String(template || '');
  out = out.replace(
    /\{\{if\s+([a-zA-Z0-9_]+)\}\}([\s\S]*?)\{\{\/if\}\}/g,
    (_, key, body) => (isBreakdownTemplateTruthy(conditions[key]) ? body : ''),
  );
  Object.entries(values).forEach(([key, val]) => {
    out = out.replaceAll(`{${key}}`, val == null ? '' : String(val));
  });
  return out;
}

export function buildBreakdownMessage({
  template = DEFAULT_BREAKDOWN_TEMPLATE,
  title = 'DESGLOSE DE TU CUENTA:',
  items = [],
  itemsText = '',
  total = 0,
  subtotal = null,
  discountPercentage = 0,
  discountAmount = null,
  itemBullet = '•',
  shoppingName = '',
  clientName = '',
  storeName = '',
  factorValue = '',
  calcMode = '',
  exchangeRate = '',
  taxPercentage = '',
  commissionPercentage = '',
  detailLines = [],
  itemsCount = null,
  balanceAdjustment = 0,
}) {
  const fmt = AMOUNT_FORMAT;
  const adj = toNumber(balanceAdjustment, 0);
  const hasAdj = Math.abs(adj) > 0.009;
  const netTotal = total + (hasAdj ? adj : 0);
  const totalLabel = netTotal < -0.009 ? 'TOTAL A FAVOR' : 'TOTAL DEUDOR';
  const showBalance = hasAdj || netTotal < -0.009;
  const balanceVal = netTotal < -0.009 ? Math.abs(netTotal) : Math.abs(adj);
  const balanceLineText =
    showBalance && balanceVal > 0.009
      ? `${netTotal < -0.009 || adj < -0.009 ? 'Saldo a favor' : 'Saldo deudor'}: $${fmt.format(balanceVal)}`
      : '';
  const detailText = (detailLines || []).filter(Boolean).join('\n');
  const balanceBlock = [balanceLineText, detailText].filter(Boolean).join('\n');
  const activeTemplate = template || DEFAULT_BREAKDOWN_TEMPLATE;
  const hasBalancePlaceholder = activeTemplate.includes('{balance_line}');
  const rawItemsText =
    itemsText ||
    (items.length > 0
      ? items.map((item) => `${itemBullet} ${item.name} – $${fmt.format(item.finalPrice)}`).join('\n')
      : 'Sin productos.');
  const itemsBlock = balanceBlock && !hasBalancePlaceholder ? `${rawItemsText}\n${balanceBlock}` : rawItemsText;
  const resolvedCount = Number.isFinite(itemsCount) ? itemsCount : items.length;
  const values = {
    title,
    items: itemsBlock,
    total: fmt.format(Math.abs(netTotal)),
    total_label: totalLabel,
    products_total: fmt.format(total),
    subtotal: fmt.format(Number.isFinite(subtotal) ? subtotal : total),
    balance_line: balanceBlock,
    balance_label: showBalance ? (netTotal < -0.009 || adj < -0.009 ? 'Saldo a favor' : 'Saldo deudor') : '',
    balance_amount: showBalance ? fmt.format(balanceVal) : '',
    discount_percentage: formatBreakdownPercent(discountPercentage),
    discount_amount: fmt.format(Number.isFinite(discountAmount) ? discountAmount : 0),
    items_count: String(resolvedCount),
    shopping_name: shoppingName || '',
    client_name: clientName || '',
    store_name: storeName || '',
    factor_value: factorValue == null ? '' : String(factorValue),
    calc_mode: calcMode || '',
    exchange_rate: exchangeRate == null ? '' : String(exchangeRate),
    tax_percentage: taxPercentage == null ? '' : String(taxPercentage),
    commission_percentage: commissionPercentage == null ? '' : String(commissionPercentage),
  };
  const conditions = {
    ...values,
    items: items.length > 0 ? items : itemsBlock,
    total: netTotal,
    total_label: totalLabel,
    products_total: total,
    subtotal: Number.isFinite(subtotal) ? subtotal : total,
    balance_line: balanceBlock,
    balance_label: values.balance_label,
    balance_amount: showBalance ? balanceVal : 0,
    balance_adjustment: adj,
    discount_percentage: toNumber(discountPercentage, 0),
    discount_amount: Number.isFinite(discountAmount) ? discountAmount : 0,
    items_count: resolvedCount,
  };
  return renderBreakdownTemplate(activeTemplate, values, conditions);
}

export function buildPercentageBreakdown(shopping, products, globalDiscount = 0, {
  getProductPaymentAmount,
  getProductEffectiveDiscountPercentage,
}) {
  if (String((shopping && shopping.calc_mode) || '').toUpperCase() !== 'PERCENTAGE') return null;
  const rate = toNumber(shopping && shopping.exchange_rate, 0);
  const taxPct = toNumber(shopping && shopping.tax_percentage, 0);
  const commissionPct = toNumber(shopping && shopping.commission_percentage, 0);
  const items = (products || []).map((product) => {
    const base = toNumber(product && product.real_price, 0) * rate;
    const totalPrice = getProductPaymentAmount(product, globalDiscount);
    const discountPct = getProductEffectiveDiscountPercentage(product, globalDiscount);
    const discount = (base * Math.max(0, discountPct)) / 100;
    const afterDiscount = Math.max(0, base - discount);
    const tax = (afterDiscount * taxPct) / 100;
    const commission = totalPrice - afterDiscount - tax;
    return { name: product.name, basePrice: base, finalPrice: base, totalPrice, discount, tax, commission };
  });
  const subtotal = items.reduce((sum, item) => sum + item.basePrice, 0);
  const discountAmount = items.reduce((sum, item) => sum + item.discount, 0);
  const taxAmount = items.reduce((sum, item) => sum + item.tax, 0);
  const commissionAmount = items.reduce((sum, item) => sum + item.commission, 0);
  return {
    items,
    subtotal,
    total: items.reduce((sum, item) => sum + item.totalPrice, 0),
    discountAmount,
    detailLines: [
      discountAmount > 0.009 ? `Descuento: -$${AMOUNT_FORMAT.format(discountAmount)}` : '',
      taxAmount > 0.009 ? `Tax (${formatBreakdownPercent(taxPct)}%): $${AMOUNT_FORMAT.format(taxAmount)}` : '',
      commissionAmount > 0.009
        ? `Comision (${formatBreakdownPercent(commissionPct)}%): $${AMOUNT_FORMAT.format(commissionAmount)}`
        : '',
    ],
  };
}
