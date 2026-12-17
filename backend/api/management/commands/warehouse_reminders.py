import os
import time
from datetime import datetime, time as clock_time, timedelta, timezone as utc_timezone
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections, transaction
from django.utils import timezone

from api.models import Client, UserProfile
from api.shortlinks import shorten_share_url
from api.system_settings import (
    DEFAULT_REMINDER_DAY, DEFAULT_REMINDER_TIME, get_system_time_zone, warehouse_reminder_schedule,
    warehouse_reminders_available, warehouse_reminders_enabled,
)
from api.views import _send_waha_text_with_profile, build_public_client_share_url, get_or_create_client_history_link
from api.warehouse_reminders import SENT, chat_id_for, deliver, eligible_clients, message_for


def scheduled_slot(now, day=DEFAULT_REMINDER_DAY, start=DEFAULT_REMINDER_TIME):
    zone = ZoneInfo(get_system_time_zone())
    today = now.astimezone(zone).date()
    scheduled_time = clock_time.fromisoformat(start)
    for date in (today, today - timedelta(days=1)):
        if date.weekday() != day:
            continue
        scheduled = datetime.combine(date, scheduled_time, zone)
        instant = scheduled.astimezone(utc_timezone.utc)
        # Skip wall-clock times that do not exist when clocks move forward.
        if instant.astimezone(zone).replace(tzinfo=None) != scheduled.replace(tzinfo=None):
            continue
        if timedelta(0) <= now.astimezone(utc_timezone.utc) - instant < timedelta(minutes=5):
            return scheduled
    return None


def in_weekly_window(now, day=DEFAULT_REMINDER_DAY, start=DEFAULT_REMINDER_TIME):
    return scheduled_slot(now, day, start) is not None


class Command(BaseCommand):
    help = 'Preview the weekly warehouse reminders or run the opt-in scheduler.'

    def add_arguments(self, parser):
        modes = parser.add_mutually_exclusive_group()
        modes.add_argument('--serve', action='store_true')
        modes.add_argument('--mark-sent', type=int, nargs='+')

    def handle(self, *args, **options):
        if options['mark_sent']:
            ids = set(options['mark_sent'])
            with transaction.atomic():
                rows = list(Client.objects.select_for_update().filter(pk__in=ids))
                if len(rows) != len(ids) or any(row.warehouse_reminder_status == 'sending' for row in rows):
                    raise CommandError('Revisa los IDs iniciales o espera a que termine el envío.')
                Client.objects.filter(pk__in=ids).update(warehouse_reminder_status=SENT)
            self.stdout.write(f'{len(ids)} client@s registrados como avisados.')
            return

        if not options['serve']:
            today = timezone.now().astimezone(ZoneInfo(get_system_time_zone())).date()
            candidates = [(client.pk, max(days), len(days)) for client, days in eligible_clients(today)
                          if chat_id_for(client, None)]
            for client_id, oldest, count in candidates:
                self.stdout.write(f'Cliente #{client_id}: {count} producto(s), máximo {oldest} días.')
            self.stdout.write(f'{len(candidates)} pendientes.')
            return

        if not warehouse_reminders_available():
            raise CommandError('El envío programado solo está habilitado en la base de PS.')

        try:
            profile_user_id = int(os.environ['WAREHOUSE_REMINDER_WAHA_USER_ID'])
            seeded_ids = {int(value) for value in os.environ['WAREHOUSE_REMINDER_INITIAL_CLIENT_IDS'].split(',')}
        except (KeyError, ValueError):
            raise CommandError('Configura la cuenta WAHA y los IDs de client@s avisados antes de iniciar.')
        if Client.objects.filter(pk__in=seeded_ids, warehouse_reminder_status=SENT).count() != len(seeded_ids):
            raise CommandError('Falta registrar uno o más avisos iniciales.')
        profile = UserProfile.objects.filter(user_id=profile_user_id, user__is_active=True).select_related('user').first()
        if not profile or not profile.waha_api_url or not profile.waha_session:
            raise CommandError('La cuenta programada necesita una sesión WAHA configurada.')

        self.stdout.write('Programador listo. Horario y zona de Configuración del sistema.')
        last_run = None
        while True:
            now = timezone.now()
            slot = scheduled_slot(now, *warehouse_reminder_schedule())
            if slot and slot != last_run and warehouse_reminders_enabled():
                close_old_connections()
                last_run = slot
                self.send_batch(now.astimezone(slot.tzinfo).date(), profile)
                close_old_connections()
            time.sleep(30)

    def send_batch(self, today, profile):
        profile.refresh_from_db()
        if not profile.waha_api_url or not profile.waha_session or not profile.user.is_active:
            self.stderr.write('Cuenta WAHA deshabilitada o sin sesión.')
            return
        for client, days in eligible_clients(today):
            if not warehouse_reminders_enabled():
                break
            chat_id = chat_id_for(client, profile)
            if not chat_id:
                continue

            def send():
                _, token = get_or_create_client_history_link(client, profile.user)
                long_url = build_public_client_share_url(None, token)
                url = shorten_share_url(long_url, description=f'PS Historial - {client.name}'.strip(' -'))
                return _send_waha_text_with_profile(profile, chat_id, message_for(client.name, days, url))

            try:
                if deliver(client.pk, send):
                    self.stdout.write(f'Cliente #{client.pk}: WAHA confirmó.')
            except Exception as error:
                self.stderr.write(f'Cliente #{client.pk}: revisar WhatsApp ({type(error).__name__}).')
