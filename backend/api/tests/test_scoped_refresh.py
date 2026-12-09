import json
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase

from api import views
from api.models import Client, Mission, ProductItem, ShoppingPayment
from api.tests.test_access_control import api_for, make_user


class ScopedRefreshTests(TestCase):
    """Live-update notices say which client and shopping changed, and the lists can return just those."""

    def setUp(self):
        cache.clear()
        self.admin = make_user('scope-admin', 'BOTH')
        self.ana = Client.objects.create(name='Ana')
        self.bea = Client.objects.create(name='Bea')
        self.shop1 = Mission.objects.create(name='Shop 1', status='ACTIVE')
        self.shop2 = Mission.objects.create(name='Shop 2', status='ACTIVE')
        self.product = ProductItem.objects.create(client=self.ana, mission=self.shop1, name='Bolsa', charged_price='100')
        ProductItem.objects.create(client=self.bea, mission=self.shop2, name='Tenis', charged_price='50')

    def sent(self, call):
        with patch.object(views, 'get_channel_layer') as layer, patch.object(views, 'async_to_sync', side_effect=lambda fn: fn):
            call()
            return [c.args[1] for c in layer.return_value.group_send.call_args_list]

    def test_product_notice_names_its_client_and_shopping(self):
        [event] = self.sent(lambda: views.broadcast_update('products', action='updated', object_id=self.product.id))
        self.assertEqual(event['client_ids'], [self.ana.id])
        self.assertEqual(event['shopping_ids'], [self.shop1.id])

    def test_payment_notice_names_its_client_and_shopping(self):
        payment = ShoppingPayment.objects.create(client=self.ana, mission=self.shop1, amount='20')
        [event] = self.sent(lambda: views.broadcast_update('payments', action='updated', object_id=payment.id))
        self.assertEqual((event['client_ids'], event['shopping_ids']), ([self.ana.id], [self.shop1.id]))

    def test_deleting_a_payment_still_names_its_client_and_shopping(self):
        payment = ShoppingPayment.objects.create(client=self.ana, mission=self.shop1, amount='20')
        with patch.object(views, 'get_channel_layer') as layer, patch.object(views, 'async_to_sync', side_effect=lambda fn: fn):
            self.assertEqual(api_for(self.admin).delete(f'/api/payments/{payment.id}/').status_code, 204)
        events = [c.args[1] for c in layer.return_value.group_send.call_args_list if c.args[1]['model'] == 'payments']
        self.assertEqual((events[-1]['client_ids'], events[-1]['shopping_ids']), ([self.ana.id], [self.shop1.id]))

    def test_unknown_or_missing_object_sends_no_scope(self):
        [event] = self.sent(lambda: views.broadcast_update('products', action='deleted', object_id=999999))
        self.assertEqual((event['client_ids'], event['shopping_ids']), ([], []))

    def test_lists_filtered_by_ids_match_the_full_lists(self):
        api = api_for(self.admin)
        full_clients = json.loads(api.get('/api/clients/').content)
        some_clients = json.loads(api.get(f'/api/clients/?ids={self.ana.id}').content)
        self.assertEqual(some_clients, [c for c in full_clients if c['id'] == self.ana.id])
        full_shops = json.loads(api.get('/api/shoppings/').content)
        some_shops = json.loads(api.get(f'/api/shoppings/?ids={self.shop2.id},{self.shop1.id}').content)
        self.assertEqual(some_shops, [s for s in full_shops if s['id'] in (self.shop1.id, self.shop2.id)])

    def test_bad_ids_are_ignored_safely(self):
        api = api_for(self.admin)
        self.assertEqual(json.loads(api.get('/api/clients/?ids=abc,,-1').content), [])
