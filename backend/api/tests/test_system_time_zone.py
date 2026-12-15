import shutil
import tempfile
from datetime import datetime, timezone as dt_timezone
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from api import system_settings
from api.models import Client, Mission, ProductItem, Shipment
from api.tests.test_access_control import api_for, make_user


class SystemTimeZoneTests(TestCase):
    def setUp(self):
        cache.clear()
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        self.enterContext(override_settings(MEDIA_ROOT=self.media))
        self.enterContext(patch.object(system_settings, 'settings_file', lambda: system_settings.Path(self.media) / 'system_settings.json'))
        self.enterContext(patch('api.views.broadcast_update'))
        self.admin = make_user('tz-admin', 'BOTH')
        self.seller = make_user('tz-seller', 'AV')

    def test_default_is_matamoros_and_lists_the_choices(self):
        response = api_for(self.seller).get('/api/settings/system/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['time_zone'], 'America/Matamoros')
        values = [option['value'] for option in response.data['time_zones']]
        self.assertIn('America/Matamoros', values)
        self.assertIn('America/Mexico_City', values)
        self.assertTrue(all(option['label'] for option in response.data['time_zones']))

    def test_signed_out_people_cannot_read_or_change_it(self):
        self.assertEqual(api_for().get('/api/settings/system/').status_code, 401)
        self.assertEqual(api_for().patch('/api/settings/system/', {'time_zone': 'America/Monterrey'}, format='json').status_code, 401)

    def test_only_an_admin_changes_it_and_only_to_a_listed_zone(self):
        self.assertEqual(api_for(self.seller).patch('/api/settings/system/', {'time_zone': 'America/Monterrey'}, format='json').status_code, 403)
        self.assertEqual(api_for(self.admin).patch('/api/settings/system/', {'time_zone': 'Mars/Base'}, format='json').status_code, 400)
        self.assertEqual(api_for(self.admin).patch('/api/settings/system/', {'time_zone': '../../etc'}, format='json').status_code, 400)
        response = api_for(self.admin).patch('/api/settings/system/', {'time_zone': 'America/Monterrey'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['time_zone'], 'America/Monterrey')
        self.assertEqual(api_for(self.seller).get('/api/settings/system/').data['time_zone'], 'America/Monterrey')

    def test_reminder_switch_is_admin_only_and_unavailable_in_dev(self):
        path = '/api/settings/system/'
        key = 'warehouse_reminders_enabled'
        admin = api_for(self.admin)
        self.assertFalse(admin.get(path).data[key])
        self.assertEqual(admin.patch(path, {key: True}, format='json').status_code, 400)
        self.assertEqual(api_for(self.seller).patch(path, {key: True}, format='json').status_code, 403)

    @patch('api.system_settings.warehouse_reminders_available', return_value=True)
    def test_reminder_switch_preserves_system_time_zone(self, available):
        path = '/api/settings/system/'
        key = 'warehouse_reminders_enabled'
        admin = api_for(self.admin)
        self.assertEqual(admin.patch(path, {key: 'true'}, format='json').status_code, 400)
        self.assertTrue(admin.patch(path, {key: True, 'time_zone': 'America/Cancun'}, format='json').data[key])
        paused = admin.patch(path, {key: False}, format='json').data
        self.assertFalse(paused[key])
        self.assertEqual(paused['time_zone'], 'America/Cancun')

    @patch('api.system_settings.warehouse_reminders_available', return_value=True)
    def test_reminder_schedule_validates_day_and_time_without_overwriting_switch(self, available):
        path = '/api/settings/system/'
        admin = api_for(self.admin)
        default = admin.get(path).data
        self.assertEqual((default['warehouse_reminder_day'], default['warehouse_reminder_time']), (4, '21:00'))
        for day, time in [(7, '12:00'), (True, '12:00'), (2, '24:00'), (2, '12:99')]:
            payload = {'warehouse_reminder_day': day, 'warehouse_reminder_time': time}
            self.assertEqual(admin.patch(path, payload, format='json').status_code, 400)
        self.assertEqual(admin.patch(path, {'warehouse_reminders_enabled': True}, format='json').status_code, 200)
        response = admin.patch(path, {'warehouse_reminder_day': 2, 'warehouse_reminder_time': '19:35'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['warehouse_reminders_enabled'])
        self.assertEqual(system_settings.warehouse_reminder_schedule(), (2, '19:35'))

    def test_a_damaged_settings_file_falls_back_to_matamoros(self):
        system_settings.settings_file().write_text('{not json', encoding='utf-8')
        self.assertEqual(system_settings.get_system_time_zone(), 'America/Matamoros')
        system_settings.settings_file().write_text('{"time_zone": "Mars/Base"}', encoding='utf-8')
        self.assertEqual(system_settings.get_system_time_zone(), 'America/Matamoros')

    def test_first_evidence_payment_date_uses_the_system_zone(self):
        customer = Client.objects.create(name='TZ client')
        mission = Mission.objects.create(name='TZ mission', status='COMPLETED')
        shipment = Shipment.objects.create(client=customer, mission=mission, carrier='DHL', tracking_number='T', status='PENDING')
        shipment.products.add(ProductItem.objects.create(client=customer, mission=mission, name='Item', charged_price='10'))
        system_settings.set_system_time_zone('America/Cancun')
        # 5 Dec 05:30 UTC: still 4 Dec in Matamoros (23:30), already 5 Dec in Cancun (00:30).
        moment = datetime(2026, 12, 5, 5, 30, tzinfo=dt_timezone.utc)
        proof = SimpleUploadedFile('proof.png', b'proof', content_type='image/png')
        with patch('django.utils.timezone.now', return_value=moment):
            response = api_for(self.admin).post(f'/api/shipments/{shipment.id}/upload-evidence/', {'files': [proof]}, format='multipart')
        self.assertEqual(response.status_code, 201)
        shipment.refresh_from_db()
        self.assertEqual(str(shipment.payment_date), '2026-12-05')
