import hashlib
from urllib import error as urllib_error
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import (
    Client,
    ClientHistoryShareLink,
    ProductItem,
    Shipment,
    ShipmentShareLink,
    UserProfile,
)


class ShipmentWhatsAppSentTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='wa-shipment-operator')
        UserProfile.objects.create(
            user=self.user,
            waha_api_url='https://example.invalid/api/sendText',
            waha_session='default',
        )
        self.client_record = Client.objects.create(name='Clienta Prueba', phone='5551234567')
        self.shipment = Shipment.objects.create(client=self.client_record)
        self.shipment.products.add(ProductItem.objects.create(client=self.client_record, name='Producto'))
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    @patch('api.views.broadcast_update')
    @patch('api.views._send_waha_text_with_profile', return_value={'ok': True, 'chat_id': '5215551234567@c.us'})
    def test_send_marks_shipment_in_db_broadcasts_and_allows_resend(self, send, broadcast):
        self.assertIsNone(self.shipment.whatsapp_sent_at)

        payload = {
            'chat_id': '5215551234567@c.us',
            'text': 'Cierre de cajita',
            'shipment_id': self.shipment.pk,
        }
        first = self.api.post('/api/whatsapp/send-text/', payload, format='json')
        self.assertEqual(first.status_code, 200, first.data)
        self.assertTrue(first.data['ok'])
        self.assertEqual(first.data['shipment_id'], self.shipment.pk)
        self.assertTrue(first.data['whatsapp_sent_at'])

        self.shipment.refresh_from_db()
        first_sent_at = self.shipment.whatsapp_sent_at
        self.assertIsNotNone(first_sent_at)
        broadcast.assert_called_once_with('shipments', action='updated', object_id=self.shipment.pk)

        # Visible in both list and detail endpoints for every user/device.
        list_resp = self.api.get('/api/shipments/')
        self.assertEqual(list_resp.status_code, 200)
        list_items = list_resp.data if isinstance(list_resp.data, list) else list_resp.data['results']
        self.assertIsNotNone(list_items[0]['whatsapp_sent_at'])
        detail_resp = self.api.get(f'/api/shipments/{self.shipment.pk}/')
        self.assertEqual(detail_resp.status_code, 200)
        self.assertIsNotNone(detail_resp.data['whatsapp_sent_at'])

        # Resending is allowed and refreshes the timestamp.
        second = self.api.post('/api/whatsapp/send-text/', payload, format='json')
        self.assertEqual(second.status_code, 200, second.data)
        self.shipment.refresh_from_db()
        self.assertGreaterEqual(self.shipment.whatsapp_sent_at, first_sent_at)
        self.assertEqual(send.call_count, 2)

    @patch('api.views.broadcast_update')
    @patch(
        'api.views._send_waha_text_with_profile',
        side_effect=urllib_error.URLError('connection refused'),
    )
    def test_waha_failure_does_not_mark_shipment_sent(self, send, broadcast):
        response = self.api.post(
            '/api/whatsapp/send-text/',
            {'chat_id': '5215551234567@c.us', 'text': 'Hola', 'shipment_id': self.shipment.pk},
            format='json',
        )
        self.assertEqual(response.status_code, 502)
        self.shipment.refresh_from_db()
        self.assertIsNone(self.shipment.whatsapp_sent_at)
        broadcast.assert_not_called()

    @patch('api.views._send_waha_text_with_profile', return_value={'ok': True})
    def test_invalid_or_missing_shipment_id_rejected_before_waha(self, send):
        bad = self.api.post(
            '/api/whatsapp/send-text/',
            {'chat_id': '5215551234567@c.us', 'text': 'Hola', 'shipment_id': 'abc'},
            format='json',
        )
        self.assertEqual(bad.status_code, 400)
        missing = self.api.post(
            '/api/whatsapp/send-text/',
            {'chat_id': '5215551234567@c.us', 'text': 'Hola', 'shipment_id': 999999},
            format='json',
        )
        self.assertEqual(missing.status_code, 404)
        send.assert_not_called()

    @patch('api.views.broadcast_update')
    @patch('api.views._send_waha_text_with_profile', return_value={'ok': True})
    def test_whatsapp_sent_at_is_read_only_and_hidden_from_public_links(self, send, broadcast):
        # Direct PATCH cannot forge or clear whatsapp_sent_at.
        self.api.patch(
            f'/api/shipments/{self.shipment.pk}/',
            {'whatsapp_sent_at': '2026-12-16T00:00:00Z'},
            format='json',
        )
        self.shipment.refresh_from_db()
        self.assertIsNone(self.shipment.whatsapp_sent_at)

        # Send legitimately, then verify public links never expose whatsapp_sent_at.
        resp = self.api.post(
            '/api/whatsapp/send-text/',
            {'chat_id': '5215551234567@c.us', 'text': 'Hola', 'shipment_id': self.shipment.pk},
            format='json',
        )
        self.assertEqual(resp.status_code, 200)

        token = 'test-wa-sent-public-token'
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        ClientHistoryShareLink.objects.create(client=self.client_record, public_token=token, token_hash=token_hash)
        ShipmentShareLink.objects.create(shipment=self.shipment, token_hash=token_hash)

        self.api.force_authenticate(None)
        for variant in ('client', 'shipment'):
            with self.subTest(variant=variant):
                public_resp = self.api.get(f'/api/public/{variant}-share/{token}/')
                self.assertEqual(public_resp.status_code, 200)
                self.assertNotContains(public_resp, 'whatsapp_sent_at')
