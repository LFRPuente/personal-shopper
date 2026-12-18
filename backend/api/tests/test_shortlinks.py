import json
import os
import re
from datetime import date, timedelta
from io import BytesIO
from urllib import error as urllib_error
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from api.management.commands.warehouse_reminders import Command
from api.models import Client, ClientHistoryShareLink, ProductItem, UserProfile
from api.shortlinks import generate_shipment_slug, shorten_share_url


class _FakeResponse:
    def __init__(self, payload):
        self._body = json.dumps(payload).encode('utf-8')

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class ShortlinksTests(TestCase):
    def test_shipment_slug_has_three_random_letters_plus_id(self):
        slug = generate_shipment_slug(195)
        self.assertRegex(slug, r'^[A-Za-z]{3}195$')

    def test_unconfigured_kutt_returns_long_url(self):
        with patch.dict(os.environ, {'KUTT_API_URL': '', 'KUTT_API_KEY': ''}):
            url = 'https://ps.servidorfs.com/share/client/abc123/'
            self.assertEqual(shorten_share_url(url), url)

    def test_client_history_reuses_same_target_without_customurl(self):
        captured = []

        def fake_urlopen(req, timeout=3.0):
            captured.append(json.loads(req.data.decode('utf-8')))
            return _FakeResponse({'link': 'http://g02u.link/AbC123'})

        with patch.dict(os.environ, {'KUTT_API_URL': 'http://kutt.local/api/v2/links', 'KUTT_API_KEY': 'k'}):
            with patch('api.shortlinks.urllib_request.urlopen', side_effect=fake_urlopen):
                out = shorten_share_url('https://ps.servidorfs.com/share/client/tok123/', description='PS Historial - Nina')

        self.assertEqual(out, 'https://g02u.link/AbC123')
        self.assertEqual(len(captured), 1)
        self.assertTrue(captured[0]['reuse'])
        self.assertNotIn('customurl', captured[0])
        self.assertEqual(captured[0]['target'], 'https://ps.servidorfs.com/share/client/tok123/')

    def test_shipment_link_uses_custom_slug_and_retries_on_400_collision(self):
        attempts = []

        def fake_urlopen(req, timeout=3.0):
            body = json.loads(req.data.decode('utf-8'))
            attempts.append(body)
            if len(attempts) == 1:
                raise urllib_error.HTTPError(req.full_url, 400, 'Bad Request', {}, BytesIO(b'{"error":"Custom URL is already in use."}'))
            return _FakeResponse({'link': f'https://g02u.link/{body["customurl"]}'})

        with patch.dict(os.environ, {'KUTT_API_URL': 'http://kutt.local/api/v2/links', 'KUTT_API_KEY': 'k'}):
            with patch('api.shortlinks.urllib_request.urlopen', side_effect=fake_urlopen):
                out = shorten_share_url(
                    'https://ps.servidorfs.com/share/client/tok123/?focus_shipment_id=195',
                    shipment_id=195,
                    description='PS Envio #195 - Nina',
                )

        self.assertEqual(len(attempts), 2)
        self.assertTrue(all(a['reuse'] is True for a in attempts))
        self.assertRegex(out, r'^https://g02u\.link/[A-Za-z]{3}195$')

    def test_kutt_outage_falls_back_to_long_url(self):
        long_url = 'https://ps.servidorfs.com/share/client/tok123/?focus_shipment_id=195'
        with patch.dict(os.environ, {'KUTT_API_URL': 'http://kutt.local/api/v2/links', 'KUTT_API_KEY': 'k'}):
            with patch('api.shortlinks.urllib_request.urlopen', side_effect=urllib_error.URLError('down')):
                self.assertEqual(shorten_share_url(long_url, shipment_id=195), long_url)

    def test_client_share_links_endpoint_shortens_with_and_without_shipment(self):
        user = User.objects.create_user(username='shortlink-tester')
        client = Client.objects.create(name='Nina 9995')
        api = APIClient()
        api.force_authenticate(user)

        with patch('api.views.shorten_share_url', return_value='https://g02u.link/kXm195') as mock_shorten:
            resp = api.post('/api/client-share-links/', {'client': client.pk, 'focus_shipment_id': 195}, format='json')
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data['share_url'], 'https://g02u.link/kXm195')
        self.assertTrue(resp.data['shortened'])
        self.assertIn('?focus_shipment_id=195', resp.data['long_share_url'])
        self.assertEqual(mock_shorten.call_args.kwargs['shipment_id'], 195)

        # Fallback when Kutt returns long URL untouched
        with patch('api.views.shorten_share_url', side_effect=lambda url, **kw: url):
            resp2 = api.post('/api/client-share-links/', {'client': client.pk, 'focus_shipment_id': 195}, format='json')
        self.assertEqual(resp2.status_code, 201)
        self.assertFalse(resp2.data['shortened'])
        self.assertIn('/share/client/', resp2.data['share_url'])
        self.assertIn('?focus_shipment_id=195', resp2.data['share_url'])

    @patch('api.management.commands.warehouse_reminders.warehouse_reminders_enabled', return_value=True)
    @patch('api.management.commands.warehouse_reminders.shorten_share_url', return_value='https://g02u.link/Shared1')
    @patch('api.management.commands.warehouse_reminders._send_waha_text_with_profile', return_value={'ok': True})
    def test_automatic_warehouse_reminder_uses_short_link(self, send_mock, shorten_mock, enabled_mock):
        today = date(2026, 12, 18)
        client = Client.objects.create(name='Ana 1111', phone='5550001111')
        ProductItem.objects.create(
            client=client, name='Bolsa', status='BOUGHT', purchase_date=today - timedelta(days=35),
        )
        profile = UserProfile.objects.create(
            user=User.objects.create_user('auto-short-worker'),
            waha_api_url='https://example.invalid',
            waha_session='test',
        )
        Command().send_batch(today, profile)
        shorten_mock.assert_called_once()
        self.assertIn('https://g02u.link/Shared1', send_mock.call_args.args[2])

    @patch('api.views.broadcast_update')
    def test_creating_client_via_api_automatically_creates_active_share_link(self, broadcast_mock):
        user = User.objects.create_user(username='client-creator')
        api = APIClient()
        api.force_authenticate(user)

        resp = api.post('/api/clients/', {'name': 'Clienta Nueva', 'phone': '5559998888'}, format='json')
        self.assertEqual(resp.status_code, 201, resp.data)
        client_id = resp.data['id']

        link = ClientHistoryShareLink.objects.filter(client_id=client_id, is_active=True).first()
        self.assertIsNotNone(link)
        self.assertTrue(link.public_token)
        self.assertEqual(link.created_by_id, user.id)

        # Public share link works immediately without pressing any copy button first.
        api.force_authenticate(None)
        pub = api.get(f'/api/public/client-share/{link.public_token}/')
        self.assertEqual(pub.status_code, 200)
        self.assertEqual(pub.data['client_name'], 'Clienta Nueva')

    def test_ensure_client_share_links_command_backfills_missing_without_touching_existing(self):
        user = User.objects.create_user(username='backfill-tester')
        existing_client = Client.objects.create(name='Ya Tiene', added_by=user)
        existing_link = ClientHistoryShareLink.objects.create(
            client=existing_client,
            public_token='keep-this-exact-token',
            token_hash='a' * 64,
            created_by=user,
            is_active=True,
        )
        missing_a = Client.objects.create(name='Pendiente A', added_by=user)
        missing_b = Client.objects.create(name='Pendiente B')

        call_command('ensure_client_share_links', '--dry-run')
        self.assertFalse(ClientHistoryShareLink.objects.filter(client=missing_a).exists())

        call_command('ensure_client_share_links')
        existing_link.refresh_from_db()
        self.assertEqual(existing_link.public_token, 'keep-this-exact-token')
        self.assertTrue(ClientHistoryShareLink.objects.filter(client=missing_a, is_active=True).exclude(public_token='').exists())
        self.assertTrue(ClientHistoryShareLink.objects.filter(client=missing_b, is_active=True).exclude(public_token='').exists())

    def test_public_share_meta_returns_clean_client_title_without_numbers(self):
        import hashlib
        client = Client.objects.create(name='María José 9995')
        token = 'meta-preview-token-123'
        link = ClientHistoryShareLink.objects.create(
            client=client,
            public_token=token,
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            is_active=True,
        )
        api = APIClient()

        # Client history URL
        resp = api.get('/api/public/share-meta/', HTTP_X_ORIGINAL_URI=f'/share/client/{token}/')
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp['X-Share-Title'], 'Historial de Mar&#237;a Jos&#233;')
        self.assertEqual(resp['X-Share-Description'], 'Revisa tus Compras, Saldos y Env&#237;os.')
        # Must NOT touch last_accessed_at on link previews!
        link.refresh_from_db()
        self.assertIsNone(link.last_accessed_at)

        # Focused shipment URL
        resp2 = api.get(
            '/api/public/share-meta/',
            HTTP_X_ORIGINAL_URI=f'/share/client/{token}/?focus_shipment_id=195',
        )
        self.assertEqual(resp2.status_code, 200)
        self.assertEqual(resp2['X-Share-Title'], 'Historial de Mar&#237;a Jos&#233;')
        self.assertEqual(resp2['X-Share-Description'], 'Revisa tus Compras, Saldos y Env&#237;os.')

        # Unknown token falls back gracefully (never 500, never leaks Compratelo con Pao)
        resp3 = api.get('/api/public/share-meta/', HTTP_X_ORIGINAL_URI='/share/client/nonexistent/')
        self.assertEqual(resp3.status_code, 200)
        self.assertEqual(resp3['X-Share-Title'], 'Historial')


