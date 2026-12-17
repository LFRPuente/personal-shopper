import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatProductPriceField,
  productAppliesDiscount,
  getProductPriceMultiplier,
  computeProductFinalPrice,
  computeProductStorePrice,
  computeProductDiscountedPrice,
  getProductPriceError,
  getProductRequiredError,
} from './productPricing.js';

test('factor mode multiplier applies discount only when enabled', () => {
  const calc = { calcMode: 'FACTOR', calcFactor: '24' };
  assert.equal(getProductPriceMultiplier({ apply_discount: true, discount_percentage: '10' }, calc), 21.6);
  assert.equal(getProductPriceMultiplier({ apply_discount: false, discount_percentage: '10' }, calc), 24);
  assert.equal(productAppliesDiscount(null), true);
});

test('percentage mode computes final and inverse store prices consistently', () => {
  const calc = {
    calcMode: 'PERCENTAGE',
    calcCommission: '15',
    calcTaxes: '8.25',
    calcExchangeRate: '20',
  };
  const product = { apply_discount: true, discount_percentage: '10' };
  const finalPrice = computeProductFinalPrice('100', product, calc);
  assert.ok(Math.abs(finalPrice - 100 * 0.9 * 1.15 * 1.0825 * 20) < 1e-6);
  const recoveredStore = computeProductStorePrice(finalPrice, product, calc);
  assert.ok(Math.abs(recoveredStore - 100) < 1e-6);
  assert.equal(formatProductPriceField(recoveredStore), '100.00');
  assert.equal(computeProductDiscountedPrice('100', product), 90);
});

test('required field validation checks name, shopping choice, payer, and prices', () => {
  assert.match(getProductRequiredError({ name: '' }), /nombre/i);
  assert.match(
    getProductRequiredError({ name: 'Bolsa', shopping: '' }, { mode: 'create', requireShoppingChoice: true }),
    /shopping/i,
  );
  assert.match(getProductRequiredError({ name: 'Bolsa', payer: '' }), /pagara/i);
  assert.match(getProductPriceError({ real_price: '', charged_price: '100' }), /Store Price/i);
  assert.match(getProductPriceError({ real_price: '10', charged_price: '' }), /Final Price/i);
  assert.equal(
    getProductRequiredError({ name: 'Bolsa', payer: '2', real_price: '10', charged_price: '240' }),
    '',
  );
});
