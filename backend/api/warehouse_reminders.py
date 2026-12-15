import re
from collections import defaultdict
from datetime import timedelta

from .models import Client, ProductItem

MINIMUM_DAYS = 32
SENT = 'sent'
SENDING = 'sending'
REVIEW = 'review'


def eligible_clients(today):
    products = ProductItem.objects.filter(
        status__in=['ANNOTATED', 'BOUGHT'],
        purchase_date__lte=today - timedelta(days=MINIMUM_DAYS),
        shipment__isnull=True,
        shipments__isnull=True,
        client__warehouse_reminder_status='',
    ).select_related('client').order_by('purchase_date', 'id')
    by_client = defaultdict(list)
    for product in products:
        by_client[product.client].append((today - product.purchase_date).days)
    return by_client.items()


def chat_id_for(client, profile):
    phone = re.sub(r'[^0-9]', '', client.phone or '')[:10]
    if len(phone) != 10:
        return ''
    country = re.sub(r'[^0-9]', '', client.phone_country_code or '')[:4] or '52'
    suffix = (getattr(profile, 'waha_chat_id_suffix', '') or '').strip() or '@c.us'
    return f'{country}{phone}{suffix}'


def claim(client_id):
    return Client.objects.filter(pk=client_id, warehouse_reminder_status='').update(
        warehouse_reminder_status=SENDING
    ) == 1


def finish(client_id, status):
    Client.objects.filter(pk=client_id, warehouse_reminder_status=SENDING).update(
        warehouse_reminder_status=status
    )


def deliver(client_id, send):
    if not claim(client_id):
        return False
    try:
        result = send()
        if result.get('ok') is not True:
            raise RuntimeError('WAHA no confirmó el envío.')
    except Exception:
        # A timeout can happen after WAHA accepts a message. Require review before another attempt.
        finish(client_id, REVIEW)
        raise
    finish(client_id, SENT)
    return True


def message_for(name, days, url):
    name = re.sub(r'\d+', '', name).strip(' #.:_-–—()')
    name = ' '.join(name.split())
    greeting = f'¡Hola, {name}! ✨' if name else '¡Hola! ✨'
    selected = [day for day in days if day > 45]
    overdue = bool(selected)
    selected = selected or days
    youngest, oldest = min(selected), max(selected)
    duration = f'*{oldest} días*' if youngest == oldest else f'entre *{youngest} y {oldest} días*'
    pending = '*1 producto* pendiente de envío que lleva' if len(selected) == 1 else f'*{len(selected)} productos* pendientes de envío que llevan'
    if overdue:
        policy = 'Recuerda que, por el espacio disponible y el volumen de mercancía que manejamos, nuestras políticas establecen *30 días* de resguardo sin costo. Pasado ese plazo, los productos pueden descartarse por falta de espacio y ya no nos es posible hacernos responsables.'
        availability = 'que ya no esté disponible' if len(selected) == 1 else 'que ya no estén disponibles'
        status = f'Cada client@ debe solicitar su envío dentro del plazo. Es posible {availability}, pero con gusto podemos revisar su estatus por ti.'
        closing = 'Si deseas agendar tu envío, escríbenos por aquí y con gusto te ayudamos 💛'
    else:
        policy = 'Recuerda que, por políticas de espacio y el alto volumen de mercancía que manejamos, el resguardo sin costo es de *30 días*. Pasado ese tiempo, los productos pueden descartarse por capacidad y ya no nos es posible hacernos responsables.'
        status = 'Solicitar la programación de envío a tiempo corresponde a cada client@, pero con mucho gusto revisamos su estatus por ti.'
        closing = 'Si deseas agendar tu envío, escríbenos por aquí y te apoyamos encantados 💛'
    return '\n\n'.join([
        f'📦 {greeting} Te escribimos para avisarte sobre tus productos en bodega.',
        policy,
        f'Vimos que tienes {pending} {duration} en bodega. {status}',
        closing,
        f'🔗 *Puedes revisar tus productos en tu historial:*\n{url}',
    ])
