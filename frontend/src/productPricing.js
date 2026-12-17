const toNumber = (value, fallback = 0) => {
  const num = parseFloat(value);
  return Number.isFinite(num) ? num : fallback;
};

export function formatProductPriceField(value) {
  if (value === null || typeof value === 'undefined' || String(value).trim() === '') return '';
  const num = parseFloat(value);
  return Number.isFinite(num) ? num.toFixed(2) : String(value);
}

export function productAppliesDiscount(product) {
  return !product || product.apply_discount !== false;
}

export function getProductPriceMultiplier(product, calc, discountPercent = null) {
  const discount =
    discountPercent === null
      ? toNumber(product && product.discount_percentage, 0)
      : toNumber(discountPercent, 0);
  const discountFactor = productAppliesDiscount(product)
    ? Math.max(0, 1 - discount / 100)
    : 1;
  if (String(calc && calc.calcMode).toUpperCase() === 'FACTOR') {
    return (parseFloat(calc && calc.calcFactor) || 0) * discountFactor;
  }
  return (
    discountFactor *
    (1 + (parseFloat(calc && calc.calcCommission) || 0) / 100) *
    (1 + (parseFloat(calc && calc.calcTaxes) || 0) / 100) *
    (parseFloat(calc && calc.calcExchangeRate) || 0)
  );
}

export function computeProductFinalPrice(storePrice, product, calc, discountPercent = null) {
  const num = parseFloat(storePrice);
  const mult = getProductPriceMultiplier(product, calc, discountPercent);
  return Number.isFinite(num) && Number.isFinite(mult) ? num * mult : Number.NaN;
}

export function computeProductStorePrice(finalPrice, product, calc, discountPercent = null) {
  const num = parseFloat(finalPrice);
  const mult = getProductPriceMultiplier(product, calc, discountPercent);
  return Number.isFinite(num) && Number.isFinite(mult) && mult > 0 ? num / mult : Number.NaN;
}

export function computeProductDiscountedPrice(storePrice, product, discountPercent = null) {
  const num = parseFloat(storePrice);
  const discount =
    discountPercent === null
      ? toNumber(product && product.discount_percentage, 0)
      : toNumber(discountPercent, 0);
  return Number.isFinite(num) && Number.isFinite(discount) && discount > 0
    ? num * (1 - discount / 100)
    : Number.NaN;
}

export function getProductPriceError(product) {
  const realPrice = String((product && product.real_price) || '').trim();
  const chargedPrice = String((product && product.charged_price) || '').trim();
  if (!realPrice || !Number.isFinite(parseFloat(realPrice))) {
    return 'Debes capturar un Store Price (USD) valido para guardar.';
  }
  if (!chargedPrice || !Number.isFinite(parseFloat(chargedPrice))) {
    return 'Debes capturar un Final Price (MXN) valido para guardar.';
  }
  return '';
}

export function getProductRequiredError(product, { mode, requireShoppingChoice } = {}) {
  if (!String((product && product.name) || '').trim()) {
    return 'Debes capturar el nombre del producto para guardar.';
  }
  if (mode === 'create' && requireShoppingChoice && !String((product && product.shopping) || '').trim()) {
    return 'Debes seleccionar la shopping para este producto.';
  }
  const payerId = parseInt(product && product.payer, 10);
  if (!Number.isInteger(payerId) || payerId <= 0) {
    return 'Debes seleccionar quien pagara este producto.';
  }
  return getProductPriceError(product);
}
