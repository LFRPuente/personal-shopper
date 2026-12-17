import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBreakdownBaseAmount,
  renderBreakdownTemplate,
  buildBreakdownMessage,
  buildPercentageBreakdown,
} from './breakdownTemplate.js';

test('getBreakdownBaseAmount prefers charged_price and falls back to real_price', () => {
  assert.equal(getBreakdownBaseAmount({ charged_price: '250.50', real_price: '100' }), 250.5);
  assert.equal(getBreakdownBaseAmount({ charged_price: null, real_price: '80' }), 80);
  assert.equal(getBreakdownBaseAmount({}), 0);
});

test('renderBreakdownTemplate evaluates conditional blocks and placeholders', () => {
  const tpl = '{title}\n{items}{{if balance_line}}\n{balance_line}{{/if}}\n{total_label}: ${total}';
  const rendered = renderBreakdownTemplate(
    tpl,
    { title: 'CUENTA', items: '• Bolsa – $500.00', balance_line: '', total_label: 'TOTAL DEUDOR', total: '500.00' },
    { balance_line: '' },
  );
  assert.equal(rendered, 'CUENTA\n• Bolsa – $500.00\nTOTAL DEUDOR: $500.00');
});

test('buildBreakdownMessage formats credit balance as TOTAL A FAVOR', () => {
  const msg = buildBreakdownMessage({
    template: '{title}\n{items}\n{total_label}: ${total}',
    items: [{ name: 'Perfume', finalPrice: 200 }],
    total: 200,
    balanceAdjustment: -350,
  });
  assert.match(msg, /Saldo a favor: \$150\.00/);
  assert.match(msg, /TOTAL A FAVOR: \$150\.00/);
});

test('buildPercentageBreakdown separates discount, tax, and commission lines', () => {
  const result = buildPercentageBreakdown(
    { calc_mode: 'PERCENTAGE', exchange_rate: '20', tax_percentage: '8', commission_percentage: '10' },
    [{ name: 'Tenis', real_price: '10' }],
    10,
    {
      getProductPaymentAmount: () => 213.84,
      getProductEffectiveDiscountPercentage: () => 10,
    },
  );
  assert.equal(result.subtotal, 200);
  assert.equal(result.discountAmount, 20);
  assert.ok(result.detailLines.some((l) => l.includes('Descuento: -$20.00')));
  assert.ok(result.detailLines.some((l) => l.includes('Tax (8%): $14.40')));
  assert.ok(result.detailLines.some((l) => l.includes('Comision (10%): $19.44')));
});
