import hashlib
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from api.models import (
    Client,
    ClientHistoryShareLink,
    Mission,
    ProductItem,
    Receipt,
    Shipment,
    ShipmentShareLink,
    StockCatalogProduct,
    Store,
    UserProfile,
)


def make_user(username, role, **profile):
    user = User.objects.create_user(username=username, password='test-pass-123')
    UserProfile.objects.create(user=user, role=role, **profile)
    return user


def api_for(user=None):
    api = APIClient()
    if user is not None:
        api.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(user)}')
    return api


class AccessControlBase(TestCase):
    def setUp(self):
        cache.clear()
        self.enterContext(patch('api.views.broadcast_update'))
        self.admin = make_user('admin-user', 'BOTH', waha_api_key='admin-key', waha_api_url='http://waha.test/send', waha_session='s1')
        self.seller = make_user('seller-user', 'AV', waha_api_key='seller-key')
        self.customer = Client.objects.create(name='Access test', shipping_address='Street 1')
        self.mission = Mission.objects.create(name='Access mission', status='COMPLETED')
        self.store = Store.objects.create(name='Access store')
        self.receipt = Receipt.objects.create(client=self.customer)
        self.product = ProductItem.objects.create(
            client=self.customer, mission=self.mission, store=self.store, payer=self.admin,
            receipt=self.receipt, name='Item', charged_price='120.50', real_price='80.25', status='BOUGHT',
        )


class PrivateEndpointsRequireLoginTests(AccessControlBase):
    def test_anonymous_cannot_read_or_write_products(self):
        api = api_for()
        self.assertEqual(api.get('/api/products/').status_code, 401)
        self.assertEqual(api.get(f'/api/products/{self.product.id}/').status_code, 401)
        self.assertEqual(api.post('/api/products/', {'name': 'x', 'client': self.customer.id}, format='json').status_code, 401)
        self.assertEqual(api.patch(f'/api/products/{self.product.id}/', {'name': 'changed'}, format='json').status_code, 401)
        self.assertEqual(api.delete(f'/api/products/{self.product.id}/').status_code, 401)
        self.product.refresh_from_db()
        self.assertEqual(self.product.name, 'Item')
        self.assertEqual(ProductItem.objects.count(), 1)

    def test_anonymous_cannot_read_or_write_receipts(self):
        api = api_for()
        self.assertEqual(api.get('/api/receipts/').status_code, 401)
        self.assertEqual(api.get(f'/api/receipts/{self.receipt.id}/').status_code, 401)
        self.assertEqual(api.post('/api/receipts/', {'client': self.customer.id}, format='json').status_code, 401)
        self.assertEqual(api.delete(f'/api/receipts/{self.receipt.id}/').status_code, 401)
        self.assertEqual(api.post('/api/scan-receipt/', {'receipt': 'x'}).status_code, 401)
        self.assertEqual(Receipt.objects.count(), 1)

    def test_every_private_route_rejects_anonymous(self):
        api = api_for()
        for path in [
            'clients', 'shoppings', 'missions', 'stores', 'requests', 'payments', 'shipments',
            'expenses', 'stock-products', 'reviews', 'review-alternatives', 'users', 'auth/me',
            'store-recommendations', 'shipping-carrier-recommendations', 'reviews/unread-summary',
        ]:
            with self.subTest(path=path):
                self.assertEqual(api.get(f'/api/{path}/').status_code, 401)

    def test_logged_in_user_keeps_product_and_receipt_access(self):
        api = api_for(self.seller)
        self.assertEqual(api.get('/api/products/').status_code, 200)
        self.assertEqual(api.get(f'/api/products/{self.product.id}/').status_code, 200)
        self.assertEqual(api.get('/api/receipts/').status_code, 200)
        response = api.patch(f'/api/products/{self.product.id}/', {'name': 'Renamed'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.name, 'Renamed')


class UserManagementTests(AccessControlBase):
    payload = {'username': 'new-user', 'password': 'new-pass-123', 'role': 'BOTH'}

    def test_anonymous_cannot_register(self):
        self.assertEqual(api_for().post('/api/auth/register/', self.payload, format='json').status_code, 401)
        self.assertFalse(User.objects.filter(username='new-user').exists())

    def test_non_admin_cannot_register(self):
        self.assertEqual(api_for(self.seller).post('/api/auth/register/', self.payload, format='json').status_code, 403)
        self.assertFalse(User.objects.filter(username='new-user').exists())

    def test_admin_can_still_create_users(self):
        response = api_for(self.admin).post('/api/auth/register/', {**self.payload, 'role': 'PS'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(User.objects.get(username='new-user').userprofile.role, 'PS')

    def test_register_rejects_unknown_role(self):
        response = api_for(self.admin).post('/api/auth/register/', {**self.payload, 'role': 'ROOT'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.filter(username='new-user').exists())

    def test_user_list_hides_whatsapp_keys_but_keeps_names_and_roles(self):
        response = api_for(self.seller).get('/api/users/')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('admin-key', str(response.data))
        self.assertNotIn('seller-key', str(response.data))
        admin_row = next(row for row in response.data if row['username'] == 'admin-user')
        self.assertEqual(admin_row['profile']['role'], 'BOTH')
        self.assertIn('display_name', admin_row['profile'])
        self.assertIn('phone', admin_row['profile'])

    def test_user_detail_hides_whatsapp_key(self):
        response = api_for(self.admin).get(f'/api/users/{self.seller.id}/')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('seller-key', str(response.data))

    def test_editing_own_user_record_keeps_own_whatsapp_settings_in_response(self):
        response = api_for(self.admin).patch(f'/api/users/{self.admin.id}/', {'display_name': 'Boss'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.admin.userprofile.refresh_from_db()
        self.assertEqual(self.admin.userprofile.display_name, 'Boss')
        self.assertEqual(response.data['profile']['waha_api_key'], 'admin-key')
        self.assertEqual(response.data['profile']['waha_session'], 's1')

    def test_own_profile_still_returns_own_whatsapp_settings(self):
        response = api_for(self.admin).get('/api/auth/me/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['profile']['waha_api_key'], 'admin-key')
        self.assertEqual(response.data['profile']['waha_api_url'], 'http://waha.test/send')

    def test_non_admin_cannot_promote_or_edit_others(self):
        api = api_for(self.seller)
        response = api.patch(f'/api/users/{self.seller.id}/', {'role': 'BOTH', 'display_name': 'Me'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.seller.userprofile.refresh_from_db()
        self.assertEqual(self.seller.userprofile.role, 'AV')
        self.assertEqual(self.seller.userprofile.display_name, 'Me')
        self.assertEqual(api.patch(f'/api/users/{self.admin.id}/', {'role': 'AV'}, format='json').status_code, 403)
        self.assertEqual(api.delete(f'/api/users/{self.admin.id}/').status_code, 403)

    def test_admin_can_still_change_roles(self):
        response = api_for(self.admin).patch(f'/api/users/{self.seller.id}/', {'role': 'PS'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.seller.userprofile.refresh_from_db()
        self.assertEqual(self.seller.userprofile.role, 'PS')

    def test_only_admin_can_change_whatsapp_server_address(self):
        api = api_for(self.seller)
        response = api.patch('/api/auth/me/', {'waha_api_url': 'http://internal.test/'}, format='json')
        self.assertEqual(response.status_code, 403)
        self.seller.userprofile.refresh_from_db()
        self.assertEqual(self.seller.userprofile.waha_api_url, '')
        self.assertEqual(api.patch('/api/auth/me/', {'display_name': 'Seller'}, format='json').status_code, 200)
        response = api_for(self.admin).patch('/api/auth/me/', {'waha_api_url': 'http://waha.test/other'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.admin.userprofile.refresh_from_db()
        self.assertEqual(self.admin.userprofile.waha_api_url, 'http://waha.test/other')


class PublicPagesStayOpenTests(AccessControlBase):
    def setUp(self):
        super().setUp()
        self.shipment = Shipment.objects.create(
            client=self.customer, mission=self.mission, carrier='DHL', tracking_number='T1',
            shipping_address='', guide_price='80.50', client_price='120.75', status='PENDING',
        )
        self.shipment.products.add(self.product)
        self.client_token = 'client-token-for-tests'
        ClientHistoryShareLink.objects.create(
            client=self.customer, public_token=self.client_token,
            token_hash=hashlib.sha256(self.client_token.encode()).hexdigest(),
        )
        self.shipment_token = 'shipment-token-for-tests'
        ShipmentShareLink.objects.create(
            shipment=self.shipment,
            token_hash=hashlib.sha256(self.shipment_token.encode()).hexdigest(),
        )
        self.stock = StockCatalogProduct.objects.create(name='Stock item', stock_quantity=5, charged_price='10.00')
        self.enterContext(patch('api.views.get_public_stock_catalog_state', return_value={'enabled': True, 'message': ''}))

    def test_client_and_shipment_links_work_without_login(self):
        api = api_for()
        response = api.get(f'/api/public/client-share/{self.client_token}/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['client_name'], 'Access test')
        self.assertEqual(len(response.data['products']), 1)
        self.assertEqual(api.get(f'/api/public/client-shopping-share/{self.client_token}/').status_code, 200)
        response = api.get(f'/api/public/shipment-share/{self.shipment_token}/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['focus_shipment_id'], self.shipment.id)
        self.assertEqual(api.get('/api/public/client-share/wrong-token/').status_code, 404)

    def test_client_can_still_reach_build_shipment_without_login(self):
        response = api_for().post(
            f'/api/public/client-share/{self.client_token}/build-shipment/', {'products': 'bad'}, format='json',
        )
        self.assertEqual(response.status_code, 400)

    def test_public_catalog_works_without_login(self):
        api = api_for()
        response = api.get('/api/public/stock-catalog/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['products']), 1)
        self.assertEqual(api.get('/api/public/stock-catalog/status/').status_code, 200)
        self.assertEqual(api.patch('/api/public/stock-catalog/status/', {'enabled': False}, format='json').status_code, 401)

    def test_public_order_still_works_and_is_rate_limited(self):
        make_user('clau', 'BOTH', phone='8112345678', waha_api_url='http://waha.test/send', waha_session='s1')
        api = api_for()
        order = {'product': self.stock.id, 'customer_name': 'Ana', 'customer_phone': '8111111111', 'quantity': 1}
        with patch('api.views._send_waha_text_with_profile', return_value={'ok': True}) as send, \
                patch('api.throttling.PublicOrderThrottle.rate', '2/hour'):
            self.assertEqual(api.post('/api/public/stock-catalog/order/', order, format='json').status_code, 200)
            self.assertEqual(api.post('/api/public/stock-catalog/order/', order, format='json').status_code, 200)
            self.assertEqual(api.post('/api/public/stock-catalog/order/', order, format='json').status_code, 429)
            self.assertEqual(send.call_count, 2)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.sold_quantity, 2)


class LoginTests(AccessControlBase):
    def test_login_works_and_token_opens_private_api(self):
        response = api_for().post('/api/token/', {'username': 'admin-user', 'password': 'test-pass-123'}, format='json')
        self.assertEqual(response.status_code, 200)
        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        self.assertEqual(api.get('/api/clients/').status_code, 200)
        refreshed = api_for().post('/api/token/refresh/', {'refresh': response.data['refresh']}, format='json')
        self.assertEqual(refreshed.status_code, 200)

    def test_repeated_wrong_passwords_are_slowed_down(self):
        api = api_for()
        bad = {'username': 'admin-user', 'password': 'wrong'}
        with patch('api.throttling.LoginThrottle.rate', '3/min'):
            for _ in range(3):
                self.assertEqual(api.post('/api/token/', bad, format='json').status_code, 401)
            self.assertEqual(api.post('/api/token/', bad, format='json').status_code, 429)

    def test_forged_token_signed_with_old_public_keys_is_rejected(self):
        import jwt
        from django.conf import settings
        from rest_framework_simplejwt.tokens import AccessToken as Token

        payload = Token.for_user(self.admin).payload
        for old_key in ('django-insecure-docker-local', 'django-insecure-testkey'):
            self.assertNotEqual(settings.SECRET_KEY, old_key)
            forged = jwt.encode(payload, old_key, algorithm='HS256')
            api = APIClient()
            api.credentials(HTTP_AUTHORIZATION=f'Bearer {forged}')
            self.assertEqual(api.get('/api/clients/').status_code, 401)


class MediaAndSettingsTests(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
        (Path(self.media_root) / 'products').mkdir()
        (Path(self.media_root) / 'products' / 'photo.png').write_bytes(b'\x89PNG\r\n\x1a\n')

    def test_images_are_served_with_debug_off(self):
        with override_settings(DEBUG=False, MEDIA_ROOT=self.media_root):
            response = self.client.get('/media/products/photo.png')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(b''.join(response.streaming_content), b'\x89PNG\r\n\x1a\n')
            self.assertEqual(self.client.get('/media/products/').status_code, 404)
            self.assertIn(self.client.get('/media/../manage.py').status_code, (400, 404))
            self.assertIn(self.client.get('/media/%2e%2e/manage.py').status_code, (400, 404))
            self.assertEqual(self.client.get('/media/missing.png').status_code, 404)

    def test_unknown_route_does_not_leak_debug_details(self):
        with override_settings(DEBUG=False):
            response = self.client.get('/api/does-not-exist/')
        self.assertEqual(response.status_code, 404)
        self.assertNotIn(b'urlpatterns', response.content)
        self.assertNotIn(b'DEBUG', response.content)

    def test_safe_defaults(self):
        from django.conf import settings

        self.assertIn(
            'rest_framework.permissions.IsAuthenticated',
            settings.REST_FRAMEWORK['DEFAULT_PERMISSION_CLASSES'],
        )
        self.assertFalse(settings.CORS_ALLOW_ALL_ORIGINS)

    def test_cross_site_pages_get_no_cors_permission(self):
        response = self.client.get('/api/public/stock-catalog/status/', HTTP_ORIGIN='https://evil.example')
        self.assertNotIn('Access-Control-Allow-Origin', response.headers)


class RealtimeUpdatesRequireLoginTests(TestCase):
    def connect(self, query=''):
        from asgiref.sync import async_to_sync
        from channels.testing import WebsocketCommunicator

        from backend.asgi import application

        async def attempt():
            communicator = WebsocketCommunicator(application, f'/ws/updates/{query}')
            connected, _ = await communicator.connect()
            if connected:
                await communicator.disconnect()
            return connected

        return async_to_sync(attempt)()

    def test_anonymous_socket_is_refused_and_signed_in_socket_connects(self):
        user = make_user('socket-user', 'AV')
        self.assertFalse(self.connect())
        self.assertFalse(self.connect('?token=not-a-token'))
        self.assertTrue(self.connect(f'?token={AccessToken.for_user(user)}'))
