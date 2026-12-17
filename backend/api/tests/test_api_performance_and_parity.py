import os
import tempfile
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.models import Client, Mission, ProductItem, Receipt, Shipment, ShoppingPayment, ShoppingPaymentEntry, Store
from backend.settings import _postgres_options


class ApiPerformanceAndHardeningTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='perf-tester')
        self.api = APIClient()
        self.api.force_authenticate(self.user)
        self.store = Store.objects.create(name='Tienda Perf')
        self.client_obj = Client.objects.create(name='Clienta Perf', shipping_address='Calle 1')
        self.mission = Mission.objects.create(name='Shopping Perf', store=self.store, status='ACTIVE')
        self.shipment = Shipment.objects.create(
            client=self.client_obj,
            mission=self.mission,
            carrier='DHL',
            tracking_number='PERF-1',
            client_price='150.00',
        )
        self.receipts = []
        self.products = []
        for idx in range(5):
            receipt = Receipt.objects.create(client=self.client_obj, total_real_price='10.00', total_charged_price='25.00')
            self.receipts.append(receipt)
            product = ProductItem.objects.create(
                client=self.client_obj,
                mission=self.mission,
                store=self.store,
                payer=self.user,
                receipt=receipt,
                name=f'Producto {idx}',
                real_price='10.00',
                charged_price='25.00',
                status='BOUGHT',
            )
            self.shipment.products.add(product)
            self.products.append(product)
        payment = ShoppingPayment.objects.create(
            client=self.client_obj,
            mission=self.mission,
            amount='50.00',
            created_by=self.user,
        )
        payment.products.set(self.products[:2])
        ShoppingPaymentEntry.objects.create(
            payment=payment,
            amount='50.00',
            total_after='50.00',
            created_by=self.user,
        )

    def test_receipts_list_avoids_n_plus_one_and_shipment_bloat(self):
        with self.assertNumQueries(4):
            resp = self.api.get('/api/receipts/')
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 5)
        item = resp.data[0]['items'][0]
        self.assertEqual(item['shipment']['id'], self.shipment.id)
        self.assertNotIn('products_detail', item['shipment'])

    def test_products_list_avoids_n_plus_one_and_shipment_bloat(self):
        with self.assertNumQueries(3):
            resp = self.api.get('/api/products/')
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 5)
        self.assertEqual(resp.data[0]['shipment']['id'], self.shipment.id)
        self.assertNotIn('products_detail', resp.data[0]['shipment'])

    def test_clients_and_shoppings_lists_return_consistent_nested_fields(self):
        clients_resp = self.api.get('/api/clients/')
        self.assertEqual(clients_resp.status_code, 200)
        client_row = clients_resp.data[0]
        self.assertEqual(len(client_row['products']), 5)
        self.assertEqual(client_row['products'][0]['charged_price'], '25.00')
        self.assertEqual(client_row['products'][0]['shipment']['shipping_address'], 'Calle 1')
        self.assertEqual(len(client_row['payments']), 1)
        self.assertEqual(client_row['payments'][0]['products_total'], 50.0)
        self.assertEqual(client_row['payments'][0]['balance'], 0.0)
        self.assertEqual(len(client_row['payments'][0]['entries']), 1)

        shoppings_resp = self.api.get('/api/shoppings/')
        self.assertEqual(shoppings_resp.status_code, 200)
        self.assertEqual(len(shoppings_resp.data[0]['products']), 5)

    def test_media_route_blocks_dotfiles_and_json_state_files(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with open(os.path.join(tmpdir, 'system_settings.json'), 'w') as f:
                f.write('{"time_zone":"America/Matamoros"}')
            with open(os.path.join(tmpdir, '._hidden.jpg'), 'w') as f:
                f.write('x')
            with override_settings(MEDIA_ROOT=tmpdir):
                self.assertEqual(self.api.get('/media/system_settings.json').status_code, 404)
                self.assertEqual(self.api.get('/media/._hidden.jpg').status_code, 404)

    def test_postgres_pool_options_require_conn_max_age_zero(self):
        with patch.dict(os.environ, {'DB_POOL_ENABLED': 'true', 'DB_POOL_MAX_SIZE': '12', 'DB_POOL_MAX_IDLE': '240'}):
            opts = _postgres_options(0)
            self.assertIn('pool', opts)
            self.assertEqual(opts['pool']['max_size'], 12)
            self.assertEqual(opts['pool']['max_idle'], 240)
            # If someone forces CONN_MAX_AGE > 0, pool must not be attached (Django forbids combining both).
            self.assertNotIn('pool', _postgres_options(60))
        with patch.dict(os.environ, {'DB_POOL_ENABLED': 'false'}):
            self.assertNotIn('pool', _postgres_options(0))
