from datetime import date, datetime, timedelta
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient

from api.management.commands.warehouse_reminders import Command, in_weekly_window
from api.models import Client, ProductItem, Shipment, UserProfile
from api.warehouse_reminders import deliver, eligible_clients, message_for


class WarehouseReminderTests(TestCase):
    today = date(2026, 12, 18)

    def client_with_product(self, days, **fields):
        client = Client.objects.create(name='Prueba 1234', phone='5550000000', **fields)
        product = ProductItem.objects.create(
            client=client, name='Producto', status='BOUGHT', purchase_date=self.today - timedelta(days=days)
        )
        return client, product

    def test_eligibility_and_already_sent(self):
        self.client_with_product(31)
        eligible, _ = self.client_with_product(32)
        self.client_with_product(60, warehouse_reminder_status='sent')
        assigned, product = self.client_with_product(60)
        Shipment.objects.create(client=assigned).products.add(product)
        self.assertEqual(dict(eligible_clients(self.today)), {eligible: [32]})

    def test_success_blocks_a_second_send(self):
        client, _ = self.client_with_product(40)
        transport = Mock(return_value={'ok': True})
        self.assertTrue(deliver(client.pk, transport))
        self.assertFalse(deliver(client.pk, transport))
        self.assertEqual(transport.call_count, 1)
        client.refresh_from_db()
        self.assertEqual(client.warehouse_reminder_status, 'sent')

    def test_uncertain_failure_requires_review(self):
        client, _ = self.client_with_product(55)
        with self.assertRaises(TimeoutError):
            deliver(client.pk, Mock(side_effect=TimeoutError))
        client.refresh_from_db()
        self.assertEqual(client.warehouse_reminder_status, 'review')
        self.assertFalse(deliver(client.pk, Mock()))

    def test_friday_matamoros_evening(self):
        zone = ZoneInfo('America/Matamoros')
        self.assertTrue(in_weekly_window(datetime(2026, 12, 18, 21, tzinfo=zone)))
        self.assertFalse(in_weekly_window(datetime(2026, 12, 18, 20, 59, tzinfo=zone)))
        self.assertFalse(in_weekly_window(datetime(2026, 12, 19, 21, tzinfo=zone)))

    def test_custom_schedule_uses_matamoros_and_covers_midnight(self):
        zone = ZoneInfo('America/Matamoros')
        self.assertTrue(in_weekly_window(datetime(2026, 12, 16, 19, 37, tzinfo=zone), 2, '19:35'))
        self.assertFalse(in_weekly_window(datetime(2026, 12, 16, 19, 40, tzinfo=zone), 2, '19:35'))
        self.assertFalse(in_weekly_window(datetime(2026, 12, 18, 21, 0, tzinfo=zone), 2, '19:35'))
        self.assertTrue(in_weekly_window(datetime(2026, 12, 19, 0, 1, tzinfo=zone), 4, '23:59'))

    @patch('api.management.commands.warehouse_reminders.get_system_time_zone')
    def test_schedule_follows_system_zone_changes(self, get_zone):
        now = datetime(2026, 7, 17, 21, tzinfo=ZoneInfo('America/Matamoros'))
        get_zone.return_value = 'America/Matamoros'
        self.assertTrue(in_weekly_window(now))
        get_zone.return_value = 'America/Monterrey'
        self.assertFalse(in_weekly_window(now))
        self.assertTrue(in_weekly_window(now + timedelta(hours=1)))

    def test_templates_keep_age_groups_and_link(self):
        text = message_for('Prueba 1234', [62, 52, 32], 'https://ps.example/share/client/demo/')
        self.assertIn('¡Hola, Prueba!', text)
        self.assertIn('*2 productos*', text)
        self.assertIn('*52 y 62 días*', text)
        self.assertIn('https://ps.example/share/client/demo/', text)
        self.assertIn('*1 producto*', message_for('Prueba', [32], 'https://ps.example'))

    @patch('api.management.commands.warehouse_reminders.warehouse_reminders_enabled', return_value=True)
    @patch('api.management.commands.warehouse_reminders._send_waha_text_with_profile', return_value={'ok': True})
    def test_scheduled_batch_reuses_send_record(self, transport, enabled):
        client, _ = self.client_with_product(32)
        self.client_with_product(60, warehouse_reminder_status='sent')
        profile = UserProfile.objects.create(user=User.objects.create_user('scheduler'),
                                             waha_api_url='https://example.invalid', waha_session='test')
        service = Command()
        enabled.return_value = False
        service.send_batch(self.today, profile)
        transport.assert_not_called()
        enabled.return_value = True
        service.send_batch(self.today, profile)
        service.send_batch(self.today, profile)
        self.assertEqual(transport.call_count, 1)
        self.assertIn('/share/client/', transport.call_args.args[2])
        client.refresh_from_db()
        self.assertEqual(client.warehouse_reminder_status, 'sent')

    @patch('api.views.broadcast_update')
    @patch('api.views._send_waha_text_with_profile', return_value={'ok': True})
    def test_manual_send_marks_client_and_suppresses_schedule(self, send, broadcast):
        client, _ = self.client_with_product(50)
        user = User.objects.create_user('operator')
        UserProfile.objects.create(user=user, waha_api_url='https://example.invalid', waha_session='test')
        api = APIClient()
        api.force_authenticate(user)
        payload = {'warehouse_client_id': client.pk, 'text': 'Recordatorio'}
        self.assertEqual(api.post('/api/whatsapp/send-text/', payload, format='json').status_code, 200)
        self.assertEqual(api.post('/api/whatsapp/send-text/', payload, format='json').status_code, 409)
        self.assertEqual(api.get('/api/clients/').data[0]['warehouse_reminder_status'], 'sent')
        self.assertEqual(list(eligible_clients(self.today)), [])
        send.assert_called_once()
