from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from api.tests.test_access_control import make_user


class SessionRenewalTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = make_user('renew-user', 'BOTH')

    def login(self):
        response = APIClient().post('/api/token/', {'username': 'renew-user', 'password': 'test-pass-123'}, format='json')
        self.assertEqual(response.status_code, 200)
        return response.data

    def test_login_hands_out_a_refresh_pass(self):
        tokens = self.login()
        self.assertTrue(tokens['access'])
        self.assertTrue(tokens['refresh'])

    def test_renewal_gives_a_working_session_and_a_new_pass(self):
        tokens = self.login()
        response = APIClient().post('/api/token/refresh/', {'refresh': tokens['refresh']}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(response.data['refresh'], tokens['refresh'])
        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        self.assertEqual(api.get('/api/auth/me/').status_code, 200)

    def test_a_forged_or_disabled_pass_does_not_renew(self):
        self.assertEqual(APIClient().post('/api/token/refresh/', {'refresh': 'not-a-pass'}, format='json').status_code, 401)
        tokens = self.login()
        self.user.is_active = False
        self.user.save(update_fields=['is_active'])
        self.assertEqual(APIClient().post('/api/token/refresh/', {'refresh': tokens['refresh']}, format='json').status_code, 401)
