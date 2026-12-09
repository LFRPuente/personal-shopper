// Dates arrive as YYYY-MM-DD; read them as a local day so Mexico does not show the day before.
export function formatShipmentProductDate(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(raw);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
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
