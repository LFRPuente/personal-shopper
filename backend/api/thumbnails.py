"""Small versions of photos for cards and galleries.

`/media/thumbs/<original path>.webp` returns a thumbnail of `/media/<original path>`.
It is created the first time someone asks for it and saved under MEDIA_ROOT/thumbs,
next to the originals, which are never changed. Same access as the original photo.
"""
import io
import os
import posixpath
import threading
import time

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse
from PIL import Image, ImageOps

THUMB_DIR = 'thumbs'
THUMB_BOX = (640, 640)
THUMB_QUALITY = 72
ALLOWED_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp'}
CACHE_SECONDS = 60 * 60 * 24 * 30


def _open_with_fs_retry(path):
    """Retry brief ENOENT seen on macOS ExFAT/fskit VirtioFS right after file creation."""
    for attempt in range(4):
        try:
            return open(path, 'rb')
        except FileNotFoundError:
            if attempt == 3:
                raise
            time.sleep(0.05 * (attempt + 1))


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


def _build_thumbnail(relative_path):
    """Return (thumb_path, bytes_or_None). Returns bytes when freshly generated."""
    found = _safe_original(relative_path)
    if not found:
        return None, None
    clean, original = found
    root = os.path.realpath(settings.MEDIA_ROOT)
    thumb = os.path.join(root, THUMB_DIR, clean + '.webp')
    if not os.path.isfile(thumb) or os.path.getmtime(thumb) < os.path.getmtime(original):
        os.makedirs(os.path.dirname(thumb), exist_ok=True)
        with _open_with_fs_retry(original) as raw_fp:
            with Image.open(raw_fp) as image:
                image = ImageOps.exif_transpose(image)
                if image.mode not in ('RGB', 'RGBA'):
                    image = image.convert('RGBA' if 'A' in image.getbands() else 'RGB')
                image.thumbnail(THUMB_BOX)
                buf = io.BytesIO()
                image.save(buf, 'WEBP', quality=THUMB_QUALITY, method=4)
                data = buf.getvalue()
        temp = f'{thumb}.{os.getpid()}.{threading.get_ident()}.tmp'
        with open(temp, 'wb') as out_fp:
            out_fp.write(data)
        os.replace(temp, thumb)
        return thumb, data
    return thumb, None


def thumbnail_path_for(relative_path):
    thumb, _ = _build_thumbnail(relative_path)
    return thumb


def serve_thumbnail(request, path):
    if not path.endswith('.webp'):
        raise Http404()
    try:
        thumb, fresh_bytes = _build_thumbnail(path[: -len('.webp')])
    except (OSError, ValueError, Image.DecompressionBombError):
        thumb, fresh_bytes = None, None
    if not thumb:
        raise Http404()
    if fresh_bytes is not None:
        response = HttpResponse(fresh_bytes, content_type='image/webp')
    else:
        response = FileResponse(_open_with_fs_retry(thumb), content_type='image/webp')
    response['Cache-Control'] = f'public, max-age={CACHE_SECONDS}'
    return response
