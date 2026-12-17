import posixpath

from django.contrib import admin
from django.http import Http404
from django.urls import path, include, re_path
from django.views.static import serve

from django.conf import settings
from django.contrib.staticfiles.urls import staticfiles_urlpatterns

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('api.urls')),
]



def serve_media(request, path):
    # Photos and evidence keep the same public addresses as before; this route no
    # longer depends on DEBUG, so debug mode can stay off in production.
    normalized = posixpath.normpath('/' + (path or '')).lstrip('/')
    parts = [part for part in normalized.split('/') if part]
    if not parts or any(part.startswith('.') for part in parts) or normalized.lower().endswith('.json'):
        raise Http404()
    return serve(request, path, document_root=settings.MEDIA_ROOT, show_indexes=False)


from api.thumbnails import serve_thumbnail  # noqa: E402

# Small versions for cards and galleries first; everything else is the original file.
urlpatterns += [
    re_path(r'^media/thumbs/(?P<path>.+)$', serve_thumbnail),
    re_path(r'^media/(?P<path>.*)$', serve_media),
]

if settings.DEBUG:
    urlpatterns += staticfiles_urlpatterns()
