import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Run the two helpers from utils.js without loading React.
const utils = readFileSync(new URL('./utils.js', import.meta.url), 'utf8');
const grab = (name) => {
  const start = utils.indexOf(`export const ${name} =`);
  const end = utils.indexOf('\n};\n', start) + 4;
  return utils.slice(start, end).replace('export ', '');
};
const context = vm.createContext({ BACKEND_ORIGIN: 'https://ps.example', window: { location: { protocol: 'https:' } } });
vm.runInContext(`${grab('resolveMediaUrl')}\n${grab('resolveThumbUrl')}\n${grab('fallbackToOriginalImage')}\nglobalThis.h = { resolveThumbUrl, fallbackToOriginalImage };`, context);
const { resolveThumbUrl, fallbackToOriginalImage } = context.h;

test('photos in /media/ use their small version', () => {
  assert.equal(resolveThumbUrl('/media/products/bolsa.jpg'), 'https://ps.example/media/thumbs/products/bolsa.jpg.webp');
  assert.equal(resolveThumbUrl('https://ps.example/media/receipts/t.PNG'), 'https://ps.example/media/thumbs/receipts/t.PNG.webp');
});

test('anything else is left as it was', () => {
  assert.equal(resolveThumbUrl('/media/shipment_evidence/v.mp4'), 'https://ps.example/media/shipment_evidence/v.mp4');
  assert.equal(resolveThumbUrl('/media/thumbs/products/bolsa.jpg.webp'), 'https://ps.example/media/thumbs/products/bolsa.jpg.webp');
  assert.equal(resolveThumbUrl('blob:abc'), 'blob:abc');
  assert.equal(resolveThumbUrl(null), null);
});

test('a failed thumbnail switches to the original photo once', () => {
  const attrs = { src: 'thumb.webp' };
  const image = { dataset: { original: 'orig.jpg' }, getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } };
  fallbackToOriginalImage({ currentTarget: image });
  assert.equal(attrs.src, 'orig.jpg');
  fallbackToOriginalImage({ currentTarget: image });
  assert.equal(attrs.src, 'orig.jpg');
});
