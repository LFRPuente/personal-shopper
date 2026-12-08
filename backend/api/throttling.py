from rest_framework.throttling import SimpleRateThrottle


def client_address(throttle, request):
    # Cloudflare sets this header itself, so a visitor cannot fake it from outside.
    return request.META.get('HTTP_CF_CONNECTING_IP') or throttle.get_ident(request)


class LoginThrottle(SimpleRateThrottle):
    """Slows down password guessing without bothering a shared office connection."""

    scope = 'login'
    rate = '20/min'

    def get_cache_key(self, request, view):
        return f'throttle_login_{client_address(self, request)}'


class LoginUsernameThrottle(SimpleRateThrottle):
    scope = 'login_username'
    rate = '30/hour'

    def get_cache_key(self, request, view):
        username = str(request.data.get('username') or '').strip().lower()[:150]
        if not username:
            return None
        return f'throttle_login_user_{client_address(self, request)}_{username}'


class PublicOrderThrottle(SimpleRateThrottle):
    scope = 'public_order'
    rate = '30/hour'

    def get_cache_key(self, request, view):
        return f'throttle_public_order_{client_address(self, request)}'
