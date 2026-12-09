import os
import time

from django.conf import settings
from django.core.management.base import BaseCommand

from api.thumbnails import ALLOWED_EXTENSIONS, THUMB_DIR, thumbnail_path_for


class Command(BaseCommand):
    help = 'Prepare small versions of every stored photo ahead of time (originals are not touched).'

    def add_arguments(self, parser):
        parser.add_argument('--pause', type=float, default=0.02, help='Seconds to rest between photos, to stay gentle with the server.')

    def handle(self, *args, **options):
        root = os.path.realpath(settings.MEDIA_ROOT)
        made = failed = 0
        started = time.monotonic()
        for folder, dirs, files in os.walk(root):
            dirs[:] = [d for d in dirs if not (folder == root and d == THUMB_DIR)]
            for name in sorted(files):
                if os.path.splitext(name)[1].lower() not in ALLOWED_EXTENSIONS:
                    continue
                relative = os.path.relpath(os.path.join(folder, name), root).replace(os.sep, '/')
                try:
                    if thumbnail_path_for(relative):
                        made += 1
                except Exception:
                    failed += 1
                time.sleep(options['pause'])
        self.stdout.write(f'Miniaturas listas: {made}, con error: {failed}, en {time.monotonic() - started:.0f} s')
