import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShipmentProductGallery, formatShipmentProductDate } from './shipmentGallery.js';

const helpers = {
  resolveMedia: (path) => `https://ps.example${path}`,
  getProductPaymentAmount: (product) => Number(product.charged_price) * (1 - (product.discount_percentage || 0) / 100),
  formatAmount: (value) => value.toFixed(2),
};

test('a purchase date stays on the same calendar day in Mexico, in the same format as the cards', () => {
  assert.equal(formatShipmentProductDate('2026-12-08'), new Date(Date.UTC(2026, 11, 8, 12)).toLocaleDateString(undefined, { timeZone: 'UTC' }));
  assert.equal(formatShipmentProductDate(''), '');
  assert.equal(formatShipmentProductDate('no es fecha'), '');
});

test('the gallery holds only this shipment products with a photo, in the shown order', () => {
  const gallery = buildShipmentProductGallery([
    { id: 1, name: 'Bolsa', image: '/media/products/a.jpg', charged_price: '1200', purchase_date: '2026-11-30' },
    { id: 2, name: 'Sin foto', image: null, charged_price: '50' },
    { id: 3, name: 'Tenis', image: '/media/products/b.jpg', charged_price: '1000', discount_percentage: 10, shopping_date: '2026-12-01' },
  ], helpers);
  assert.deepEqual(gallery.map((entry) => entry.productId), [1, 3]);
  assert.equal(gallery[0].url, 'https://ps.example/media/products/a.jpg');
  assert.equal(gallery[0].title, 'Bolsa');
  assert.equal(gallery[0].dateLabel, formatShipmentProductDate('2026-11-30'));
  assert.equal(gallery[0].cornerLabel, '$1200.00');
  assert.equal(gallery[1].dateLabel, formatShipmentProductDate('2026-12-01'));
  assert.equal(gallery[1].cornerLabel, '$900.00');
});

test('a product without a date still shows its sale price', () => {
  const [entry] = buildShipmentProductGallery([{ id: 5, image: '/media/x.jpg', charged_price: '80' }], helpers);
  assert.equal(entry.title, 'Producto');
  assert.equal(entry.dateLabel, '');
  assert.equal(entry.cornerLabel, '$80.00');
});

test('the viewer date matches the card: the shopping day wins over the saved purchase date', () => {
  const shoppingStart = '2026-11-05T18:37:39Z';
  const [entry] = buildShipmentProductGallery([
    { id: 9, image: '/media/x.jpg', charged_price: '10', purchase_date: '2026-11-06', shopping_date: shoppingStart },
  ], helpers);
  assert.equal(entry.dateLabel, new Date(shoppingStart).toLocaleDateString(undefined, { timeZone: 'America/Matamoros' }));
});

test('a shopping that starts late at night in Matamoros keeps its Matamoros day on any device', () => {
  // 5 Nov 2026 at 9:30 pm in Matamoros is already 6 Nov in UTC.
  const lateStart = '2026-11-06T03:30:00Z';
  const expected = new Date(Date.UTC(2026, 10, 5, 12)).toLocaleDateString(undefined, { timeZone: 'UTC' });
  assert.equal(formatShipmentProductDate(lateStart), expected);
});
