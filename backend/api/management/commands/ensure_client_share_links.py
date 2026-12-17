from django.core.management.base import BaseCommand
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from api.models import Client, ClientHistoryShareLink
from api.views import get_or_create_client_history_link


class Command(BaseCommand):
    help = 'Ensure every Client has an active ClientHistoryShareLink with a public_token.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Show how many clients are missing an active link without modifying the database.',
        )

    def handle(self, *args, **options):
        now = timezone.now()
        active_links = ClientHistoryShareLink.objects.filter(
            client_id=OuterRef('pk'),
            is_active=True,
        ).exclude(
            public_token__isnull=True,
        ).exclude(
            public_token='',
        ).filter(
            Q(expires_at__isnull=True) | Q(expires_at__gt=now),
        )
        missing_qs = Client.objects.annotate(has_active_link=Exists(active_links)).filter(
            has_active_link=False
        ).select_related('added_by').order_by('id')

        total_clients = Client.objects.count()
        missing_clients = list(missing_qs)
        already_active = total_clients - len(missing_clients)

        if options['dry_run']:
            self.stdout.write(
                f'dry-run: total={total_clients}, con_link_activo={already_active}, pendientes={len(missing_clients)}'
            )
            return

        created = 0
        for client in missing_clients:
            get_or_create_client_history_link(client, client.added_by)
            created += 1

        self.stdout.write(
            f'Listo: total={total_clients}, ya_tenian={already_active}, creados={created}'
        )
