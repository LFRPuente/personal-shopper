"""Small versions of photos for cards and galleries.

`/media/thumbs/<original path>.webp` returns a thumbnail of `/media/<original path>`.
It is created the first time someone asks for it and saved under MEDIA_ROOT/thumbs,
next to the originals, which are never changed. Same access as the original photo.
"""
import os
import posixpath

from django.conf import settings
from django.http import FileResponse, Http404
from PIL import Image, ImageOps

THUMB_DIR = 'thumbs'
THUMB_BOX = (640, 640)
THUMB_QUALITY = 72
ALLOWED_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp'}
CACHE_SECONDS = 60 * 60 * 24 * 30


def _safe_original(relative_path):
    """Map 'products/x.jpg' to an existing original inside MEDIA_ROOT, or None."""
    if not relative_path or '\x00' in relative_path:
        return None
    clean = posixpath.normpath(relative_path).lstrip('/')
    if clean.startswith('..') or clean.startswith(THUMB_DIR + '/') or clean == THUMB_DIR:
        return None
    if os.path.splitext(clean)[1].lower() not in ALLOWED_EXTENSIONS:
        return None
    root = os.path.realpath(settings.MEDIA_ROOT)
    original = os.path.realpath(os.path.join(root, clean))
    if not original.startswith(root + os.sep) or not os.path.isfile(original):
        return None
    return clean, original


def thumbnail_path_for(relative_path):
    found = _safe_original(relative_path)
    if not found:
        return None
    clean, original = found
    root = os.path.realpath(settings.MEDIA_ROOT)
    thumb = os.path.join(root, THUMB_DIR, clean + '.webp')
    if not os.path.isfile(thumb) or os.path.getmtime(thumb) < os.path.getmtime(original):
        os.makedirs(os.path.dirname(thumb), exist_ok=True)
        with Image.open(original) as image:
            image = ImageOps.exif_transpose(image)
            if image.mode not in ('RGB', 'RGBA'):
                image = image.convert('RGBA' if 'A' in image.getbands() else 'RGB')
            image.thumbnail(THUMB_BOX)
            temp = thumb + '.tmp'
            image.save(temp, 'WEBP', quality=THUMB_QUALITY, method=4)
            os.replace(temp, thumb)
    return thumb


def serve_thumbnail(request, path):
    if not path.endswith('.webp'):
        raise Http404()
    try:
        thumb = thumbnail_path_for(path[: -len('.webp')])
    except (OSError, ValueError, Image.DecompressionBombError):
        thumb = None
    if not thumb:
        raise Http404()
    response = FileResponse(open(thumb, 'rb'), content_type='image/webp')
    response['Cache-Control'] = f'public, max-age={CACHE_SECONDS}'
    return response
