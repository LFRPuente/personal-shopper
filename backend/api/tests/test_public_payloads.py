import hashlib
import json

from django.core.cache import cache
from django.test import TestCase
from unittest.mock import patch
from rest_framework.test import APIClient

from api.models import (
    Client,
    ClientHistoryShareLink,
    Mission,
    ProductItem,
    Receipt,
    Shipment,
    ShipmentShareLink,
    Store,
)
from api.tests.test_access_control import make_user

INTERNAL_KEYS = {'guide_price', 'insurance_price', 'created_by', 'payer', 'payer_username', 'real_price', 'total_real_price', 'total_charged_price'}


def all_keys(value):
    if isinstance(value, dict):
        for key, child in value.items():
            yield key
            yield from all_keys(child)
    elif isinstance(value, list):
        for child in value:
            yield from all_keys(child)


def by_id(items, item_id):
    return next(item for item in items if item['id'] == item_id)


class PublicLinksShowOnlyWhatTheClientSeesTests(TestCase):
    """Client links must carry sale prices only; purchase costs stay inside the app."""

    def setUp(self):
        cache.clear()
        self.enterContext(patch('api.views.broadcast_update'))
        buyer = make_user('buyer-user', 'BOTH')
        self.customer = Client.objects.create(name='Public test', shipping_address='Street 1')
        mission = Mission.objects.create(name='Public mission', status='COMPLETED')
        store = Store.objects.create(name='Public store')
        receipt = Receipt.objects.create(client=self.customer, total_real_price='300.00', total_charged_price='450.00')
        common = dict(client=self.customer, mission=mission, store=store, payer=buyer, receipt=receipt)
        self.priced = ProductItem.objects.create(name='Con venta', charged_price='120.50', real_price='80.25', status='BOUGHT', **common)
        self.store_only = ProductItem.objects.create(name='Solo tienda', charged_price=None, real_price='95.00', status='BOUGHT', **common)
        self.pending = ProductItem.objects.create(name='Por enviar', charged_price='60.00', real_price='40.00', status='ANNOTATED', **common)
        self.shipment = Shipment.objects.create(
            client=self.customer, mission=mission, carrier='DHL', tracking_number='T1', created_by=buyer,
            shipping_address='', guide_price='80.50', client_price='120.75', includes_insurance=True,
            insurance_price='10.00', insurance_sale_price='15.00', status='PENDING',
            second_package={'carrier': 'Estafeta', 'tracking_number': 'T2', 'guide_price': '70.00', 'client_price': '99.00',
                             'includes_insurance': False, 'insurance_price': '5.00', 'insurance_sale_price': '0'},
        )
        self.shipment.products.add(self.priced, self.store_only)
        self.client_token = 'public-payload-client-token'
        ClientHistoryShareLink.objects.create(
            client=self.customer, public_token=self.client_token,
            token_hash=hashlib.sha256(self.client_token.encode()).hexdigest(),
        )
        self.shipment_token = 'public-payload-shipment-token'
        ShipmentShareLink.objects.create(
            shipment=self.shipment, token_hash=hashlib.sha256(self.shipment_token.encode()).hexdigest(),
        )

    def assert_client_view(self, data):
        leaked = INTERNAL_KEYS & set(all_keys(data))
        self.assertEqual(leaked, set(), f'internal fields reached the client: {sorted(leaked)}')
        product_lists = [data['products']] + [s.get('products_detail') or [] for s in data['shipments']]
        for products in product_lists:
            for product in products:
                if product['id'] == self.priced.id:
                    self.assertEqual(product['charged_price'], '120.50')
                if product['id'] == self.store_only.id:
                    # No sale price: the page shows no price, and the purchase price never travels.
                    self.assertIsNone(product['charged_price'])
        shipment = by_id(data['shipments'], self.shipment.id)
        self.assertEqual(shipment['client_price'], '120.75')
        self.assertEqual(shipment['insurance_sale_price'], '15.00')
        self.assertEqual(shipment['second_package']['client_price'], '99.00')
        self.assertEqual(shipment['tracking_number'], 'T1')
        self.assertEqual(sorted(p['id'] for p in shipment['products_detail']), sorted([self.priced.id, self.store_only.id]))

    def test_client_history_link_hides_purchase_costs(self):
        response = APIClient().get(f'/api/public/client-share/{self.client_token}/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assert_client_view(data)
        # The total adds sale prices only (120.50 + 60.00); the 95.00 purchase price is left out.
        self.assertAlmostEqual(data['total'], 180.50)

    def test_shipment_link_hides_purchase_costs_and_keeps_receipt_photos(self):
        response = APIClient().get(f'/api/public/shipment-share/{self.shipment_token}/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assert_client_view(data)
        self.assertEqual(len(data['receipts']), 1)
        self.assertIn('image', data['receipts'][0])

    def test_build_shipment_reply_hides_purchase_costs(self):
        response = APIClient().post(
            f'/api/public/client-share/{self.client_token}/build-shipment/', {'products': [self.pending.id]}, format='json',
        )
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        self.assertEqual(INTERNAL_KEYS & set(all_keys(data)), set())

    def test_signed_in_staff_still_see_costs(self):
        from api.tests.test_access_control import api_for
        admin = make_user('cost-admin', 'BOTH')
        data = json.loads(api_for(admin).get(f'/api/shipments/{self.shipment.id}/').content)
        self.assertEqual(data['guide_price'], '80.50')
        self.assertEqual(data['insurance_price'], '10.00')
