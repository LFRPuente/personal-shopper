import { getAppTimeZone } from './appTimeZone.js';

// The whole system runs on the time zone chosen in Settings (America/Matamoros by default).
// A plain YYYY-MM-DD is already that calendar day; a timestamp (the shopping start) is shown
// as the day it happened on in that zone.
export function formatShipmentProductDate(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)) : new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { timeZone: match ? 'UTC' : getAppTimeZone() });
}

// Every product photo of one shipment, in the order shown, for browsing in the large viewer.
export function buildShipmentProductGallery(products, { resolveMedia, getProductPaymentAmount, formatAmount }) {
  return (products || [])
    .filter((product) => product && product.image)
    .map((product) => {
      // Same date as the product card: the day of the shopping where it was bought.
      const purchaseDate = formatShipmentProductDate(
        product.shopping_date || product.mission_date || product.purchase_date,
      );
      const salePrice = getProductPaymentAmount(product);
      return {
        productId: product.id,
        url: resolveMedia(product.image),
        title: product.name || 'Producto',
        dateLabel: purchaseDate,
        cornerLabel: Number.isFinite(salePrice) ? `$${formatAmount(salePrice)}` : '',
      };
    });
}
