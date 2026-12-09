import io
import os
import shutil
import tempfile

from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient


def make_photo(path, size=(900, 1600), color=(200, 30, 90)):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.new('RGB', size, color).save(path, 'JPEG', quality=95)


class ThumbnailTests(TestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        self.enterContext(override_settings(MEDIA_ROOT=self.media))
        self.original = os.path.join(self.media, 'products', 'bolsa.jpg')
        make_photo(self.original)
        with open(self.original, 'rb') as handle:
            self.original_bytes = handle.read()

    def get(self, url):
        return APIClient().get(url)

    def test_thumbnail_is_small_webp_and_original_untouched(self):
        response = self.get('/media/thumbs/products/bolsa.jpg.webp')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/webp')
        self.assertIn('max-age', response['Cache-Control'])
        body = b''.join(response.streaming_content)
        image = Image.open(io.BytesIO(body))
        self.assertLessEqual(max(image.size), 640)
        self.assertEqual(image.size, (360, 640))
        self.assertLess(len(body), len(self.original_bytes))
        with open(self.original, 'rb') as handle:
            self.assertEqual(handle.read(), self.original_bytes)
        self.assertTrue(os.path.isfile(os.path.join(self.media, 'thumbs', 'products', 'bolsa.jpg.webp')))

    def test_original_photo_address_still_works(self):
        response = self.get('/media/products/bolsa.jpg')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(b''.join(response.streaming_content), self.original_bytes)

    def test_missing_or_unsafe_paths_are_not_found(self):
        for url in (
            '/media/thumbs/products/nope.jpg.webp',
            '/media/thumbs/../../etc/passwd.webp',
            '/media/thumbs/products/bolsa.jpg',
            '/media/thumbs/thumbs/products/bolsa.jpg.webp.webp',
            '/media/thumbs/public_stock_catalog_state.json.webp',
        ):
            self.assertIn(self.get(url).status_code, (400, 404), url)

    def test_a_replaced_photo_gets_a_fresh_thumbnail(self):
        self.get('/media/thumbs/products/bolsa.jpg.webp')
        thumb = os.path.join(self.media, 'thumbs', 'products', 'bolsa.jpg.webp')
        old = os.path.getmtime(thumb)
        make_photo(self.original, size=(1600, 900), color=(10, 200, 10))
        os.utime(self.original, (old + 10, old + 10))
        body = b''.join(self.get('/media/thumbs/products/bolsa.jpg.webp').streaming_content)
        self.assertEqual(Image.open(io.BytesIO(body)).size, (640, 360))
