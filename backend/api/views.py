from rest_framework import viewsets, status, serializers
from rest_framework.decorators import action, api_view, parser_classes, permission_classes, throttle_classes
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.pagination import PageNumberPagination
from django.contrib.auth.models import User
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.db.models import Case, Count, F, IntegerField, OuterRef, Prefetch, Q, Subquery, Value, When
from django.utils import timezone
from django.conf import settings
from django.core.files.base import ContentFile
from django.http import Http404
from collections import defaultdict
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from decimal import Decimal
from zoneinfo import ZoneInfo
import hashlib
import html
import secrets
import json
import re
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request
from .models import (
    Client,
    ProductItem,
    Receipt,
    Mission,
    UserProfile,
    LayoutMode,
    ThemeMode,
    Store,
    StoreRecommendation,
    ShippingCarrierRecommendation,
    Request,
    ProductReview,
    ReviewAlternative,
    ProductReviewMessage,
    ProductReviewMessageAttachment,
    ProductReviewReadState,
    ClientHistoryShareLink,
    ShoppingPayment,
    ShoppingPaymentEntry,
    Shipment,
    ShipmentEvidence,
    ShipmentShareLink,
    Expense,
    StockCatalogProduct,
    StockCatalogOrder,
)
from . import warehouse_reminders
from .shortlinks import shorten_share_url
from .system_settings import get_system_time_zone, system_settings_payload, update_system_settings
from .throttling import PublicOrderThrottle
from .serializers import (
    ClientSerializer,
    ClientListSerializer,
    ClientDetailSerializer,
    ProductItemSerializer,
    ProductItemNestedSerializer,
    ReceiptSerializer,
    ReceiptListSerializer,
    MissionSerializer,
    MissionListSerializer,
    MissionDetailSerializer,
    UserSerializer,
    UserDirectorySerializer,
    StoreSerializer,
    StoreRecommendationSerializer,
    ShippingCarrierRecommendationSerializer,
    RequestSerializer,
    ProductReviewSerializer,
    ReviewAlternativeSerializer,
    ClientHistoryShareLinkSerializer,
    ClientMissionShareProductSerializer,
    UserManageSerializer,
    ShoppingPaymentSerializer,
    ShipmentSerializer,
    InternalShipmentSerializer,
    ShipmentListSerializer,
    ShipmentEvidenceSerializer,
    ShipmentShareLinkSerializer,
    PublicClientReceiptSerializer,
    ExpenseSerializer,
    StockCatalogProductSerializer,
    PublicStockCatalogProductSerializer,
)
import random
from datetime import date, timedelta
import os
from pathlib import Path


# <-------- seccion 8: helper de broadcast para websocket group "updates"
def realtime_scope(model, object_id):
    """Which clients and shoppings a change touches, so open screens refresh only those."""
    if not object_id:
        return [], []
    try:
        if model == 'clients':
            return [int(object_id)], []
        if model in ('shoppings', 'missions'):
            return [], [int(object_id)]
        lookups = {
            'products': (ProductItem, 'client_id', 'mission_id'),
            'payments': (ShoppingPayment, 'client_id', 'mission_id'),
            'requests': (Request, 'client_id', 'mission_id'),
            'shipments': (Shipment, 'client_id', 'mission_id'),
            'receipts': (Receipt, 'client_id', None),
            'reviews': (ProductReview, 'product__client_id', 'product__mission_id'),
        }
        if model not in lookups:
            return [], []
        model_class, client_field, shopping_field = lookups[model]
        fields = [f for f in (client_field, shopping_field) if f]
        row = model_class.objects.filter(pk=object_id).values(*fields).first()
        if not row:
            return [], []
        client_id = row.get(client_field)
        shopping_id = row.get(shopping_field) if shopping_field else None
        return ([client_id] if client_id else []), ([shopping_id] if shopping_id else [])
    except Exception:
        return [], []


def broadcast_update(model, action='changed', object_id=None, client_ids=None, shopping_ids=None):
    channel_layer = get_channel_layer()
    if channel_layer is None:
        return
    if client_ids is None and shopping_ids is None:
        client_ids, shopping_ids = realtime_scope(model, object_id)
    async_to_sync(channel_layer.group_send)(
        'updates',
        {
            'type': 'send_update',
            'model': model,
            'action': action,
            'id': object_id,
            'client_ids': [int(i) for i in (client_ids or []) if i],
            'shopping_ids': [int(i) for i in (shopping_ids or []) if i],
        },
    )


def create_payment_entry(payment, amount, total_after, user=None, entry_kind='SHOPPING', group_token=None):
    amount_decimal = Decimal(amount or 0)
    if amount_decimal == Decimal('0'):
        return None
    return ShoppingPaymentEntry.objects.create(
        payment=payment,
        amount=amount_decimal,
        total_after=Decimal(total_after or 0),
        entry_kind=entry_kind or 'SHOPPING',
        group_token=(str(group_token).strip() or None) if group_token is not None else None,
        created_by=user,
    )


def recalculate_payment_entry_totals(payment):
    running_total = Decimal('0')
    for entry in payment.entries.order_by('created_at', 'id'):
        running_total += Decimal(entry.amount or 0)
        if Decimal(entry.total_after or 0) != running_total:
            entry.total_after = running_total
            entry.save(update_fields=['total_after'])
    if Decimal(payment.amount or 0) != running_total:
        payment.amount = running_total
        payment.save(update_fields=['amount', 'updated_at'])
    return payment


def filter_by_requested_ids(queryset, request):
    """`?ids=1,2,3` limits a list to those records (used to refresh only what changed)."""
    raw = request.query_params.get('ids')
    if raw is None:
        return queryset
    ids = []
    for part in str(raw).split(','):
        part = part.strip()
        if part.isdigit() and int(part) > 0:
            ids.append(int(part))
    return queryset.filter(pk__in=ids[:200])


def broadcast_shopping_update(action='changed', object_id=None):
    broadcast_update('shoppings', action=action, object_id=object_id)
    broadcast_update('missions', action=action, object_id=object_id)


def get_shopping_query_param(request):
    return request.query_params.get('shopping') or request.query_params.get('mission')


def get_shopping_data_value(request):
    return request.data.get('shopping', request.data.get('mission'))


# Public client links carry what the client page shows (sale prices, photos, tracking),
# never purchase costs or who on the team paid.
PUBLIC_HIDDEN_SHIPMENT_FIELDS = ('guide_price', 'insurance_price', 'created_by', 'whatsapp_sent_at')
PUBLIC_HIDDEN_PRODUCT_FIELDS = ('payer', 'payer_username', 'real_price')


def public_product_payload(product):
    data = dict(product)
    for key in PUBLIC_HIDDEN_PRODUCT_FIELDS:
        data.pop(key, None)
    if isinstance(data.get('shipment'), dict):
        data['shipment'] = public_shipment_payload(data['shipment'])
    return data


def public_shipment_payload(shipment):
    data = dict(shipment)
    for key in PUBLIC_HIDDEN_SHIPMENT_FIELDS:
        data.pop(key, None)
    if isinstance(data.get('second_package'), dict):
        data['second_package'] = {
            key: value for key, value in data['second_package'].items()
            if key not in PUBLIC_HIDDEN_SHIPMENT_FIELDS
        }
    if isinstance(data.get('products_detail'), list):
        data['products_detail'] = [public_product_payload(item) for item in data['products_detail']]
    return data


def public_receipt_payload(receipt):
    data = dict(receipt)
    data.pop('total_real_price', None)
    data.pop('total_charged_price', None)
    return data


def hash_share_token(raw_token):
    return hashlib.sha256(raw_token.encode('utf-8')).hexdigest()


def build_public_client_share_url(request, raw_token):
    base_url = os.getenv('PUBLIC_SHARE_BASE_URL', 'https://ps.servidorfs.com').rstrip('/')
    return f'{base_url}/share/client/{raw_token}/'


def build_public_shipment_share_url(request, raw_token):
    base_url = os.getenv('PUBLIC_SHARE_BASE_URL', 'https://ps.servidorfs.com').rstrip('/')
    return f'{base_url}/share/shipment/{raw_token}/'


def normalize_digits(value):
    return ''.join(ch for ch in str(value or '') if ch.isdigit())


PUBLIC_STOCK_CATALOG_STATE_FILE = Path(settings.MEDIA_ROOT) / 'public_stock_catalog_state.json'
PUBLIC_STOCK_CATALOG_DISABLED_MESSAGE = 'POR EL MOMENTO ESTAMOS TRABAJANDO PARA TI. ESPERA NUEVAS OFERTAS O CONTACTANOS A NUESTROS WHATSAPP.'


def get_public_stock_catalog_state():
    try:
        with PUBLIC_STOCK_CATALOG_STATE_FILE.open('r', encoding='utf-8') as handle:
            payload = json.load(handle)
        enabled = bool(payload.get('enabled', True))
    except FileNotFoundError:
        enabled = True
    except Exception:
        enabled = True
    return {
        'enabled': enabled,
        'message': PUBLIC_STOCK_CATALOG_DISABLED_MESSAGE,
    }


def set_public_stock_catalog_state(enabled):
    PUBLIC_STOCK_CATALOG_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        'enabled': bool(enabled),
    }
    temp_path = PUBLIC_STOCK_CATALOG_STATE_FILE.with_suffix('.tmp')
    with temp_path.open('w', encoding='utf-8') as handle:
        json.dump(payload, handle, ensure_ascii=False)
    temp_path.replace(PUBLIC_STOCK_CATALOG_STATE_FILE)
    return get_public_stock_catalog_state()


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def system_settings_view(request):
    if request.method == 'PATCH':
        if not user_is_admin(request.user):
            return Response({'error': 'Solo un administrador puede cambiar la configuración del sistema.'}, status=status.HTTP_403_FORBIDDEN)
        try:
            update_system_settings(request.data)
        except ValueError as error:
            return Response({'error': str(error)}, status=status.HTTP_400_BAD_REQUEST)
    return Response(system_settings_payload())


PUBLIC_CLIENT_SHARE_PRODUCT_STATUSES = ['ANNOTATED', 'BOUGHT', 'SHIPPED']
PAYABLE_PRODUCT_STATUSES = {'ANNOTATED', 'BOUGHT', 'SHIPPED'}


def get_shipment_summary_queryset():
    return (
        Shipment.objects.select_related('client', 'mission')
        .defer(
            'internal_comment',
            'whatsapp_sent_at',
            'package_length',
            'package_width',
            'package_height',
            'package_weight',
            'payment_date',
            'mission__client_balance_snapshots',
            'mission__ticket_image',
            'client__shipping_addresses',
        )
        .order_by('-updated_at', '-id')
    )


def get_product_nested_queryset():
    return (
        ProductItem.objects.select_related(
            'client', 'mission', 'store', 'payer', 'shipment', 'shipment__client', 'shipment__mission',
        )
        .defer(
            'mission__client_balance_snapshots',
            'mission__ticket_image',
            'client__shipping_addresses',
            'shipment__internal_comment',
            'shipment__whatsapp_sent_at',
            'shipment__package_length',
            'shipment__package_width',
            'shipment__package_height',
            'shipment__package_weight',
            'shipment__payment_date',
            'shipment__mission__client_balance_snapshots',
            'shipment__mission__ticket_image',
            'shipment__client__shipping_addresses',
        )
        .prefetch_related(Prefetch('shipments', queryset=get_shipment_summary_queryset()))
        .order_by('-created_at', '-id')
    )


def get_payment_product_queryset():
    return (
        ProductItem.objects.select_related('mission', 'payer')
        .only(
            'id',
            'name',
            'image',
            'charged_price',
            'real_price',
            'payer_id',
            'status',
            'mission_id',
            'created_at',
            'mission__id',
            'mission__name',
            'payer__id',
            'payer__username',
        )
        .order_by('-created_at', '-id')
    )


def get_payment_entry_queryset():
    return (
        ShoppingPaymentEntry.objects.select_related('created_by', 'payment__mission')
        .only(
            'id',
            'payment_id',
            'amount',
            'total_after',
            'entry_kind',
            'group_token',
            'created_by_id',
            'created_at',
            'created_by__id',
            'created_by__username',
            'payment__id',
            'payment__mission_id',
            'payment__mission__id',
            'payment__mission__name',
        )
        .order_by('-created_at', '-id')
    )


def get_payment_queryset():
    return (
        ShoppingPayment.objects.select_related('client', 'mission', 'created_by')
        .prefetch_related(
            Prefetch('products', queryset=get_payment_product_queryset()),
            Prefetch('entries', queryset=get_payment_entry_queryset()),
        )
        .order_by('-created_at', '-id')
    )


def get_payment_for_response(payment):
    return get_payment_queryset().get(id=payment.id)


def get_receipt_queryset():
    return (
        Receipt.objects.prefetch_related(
            Prefetch('items', queryset=get_product_nested_queryset()),
        )
        .order_by('-uploaded_at', '-id')
    )


def get_shipment_evidence_queryset():
    return ShipmentEvidence.objects.select_related('uploaded_by').order_by('created_at', 'id')


def get_shipment_detail_queryset():
    return (
        Shipment.objects.select_related('client', 'product', 'mission', 'created_by')
        .prefetch_related(
            Prefetch('products', queryset=get_product_nested_queryset()),
            Prefetch('evidence', queryset=get_shipment_evidence_queryset()),
        )
        .order_by('-updated_at', '-id')
    )


def calculate_client_credit_total(client):
    if not client:
        return 0
    credit_total = 0
    payments = (
        ShoppingPayment.objects.filter(client=client)
        .prefetch_related('products')
        .order_by('-created_at', '-id')
    )
    for payment in payments:
        products_total = 0
        for product in payment.products.all():
            products_total += float(product.charged_price or product.real_price or 0)
        credit_total += float(payment.amount or 0) - products_total
    return round(max(credit_total, 0), 2)


def calculate_client_share_balance_total(client):
    if not client:
        return 0

    def get_effective_product_discount_percentage(product, discount_percentage=0):
        if not product:
            return 0
        if getattr(product, 'apply_discount', True) is False:
            return 0
        product_discount = float(getattr(product, 'discount_percentage', 0) or 0)
        uses_global = getattr(product, 'discount_uses_global', True) is not False
        if uses_global and float(discount_percentage or 0) > 0:
            return float(discount_percentage or 0)
        return product_discount

    def get_discounted_product_amount(product, discount_percentage=0):
        if not product:
            return 0
        effective_discount = get_effective_product_discount_percentage(product, discount_percentage)
        discount_multiplier = max(0, 1 - float(effective_discount or 0) / 100)
        charged_price = product.charged_price
        if charged_price is not None:
            return float(charged_price) * discount_multiplier
        real_price = product.real_price
        return float(real_price or 0)

    products = list(
        ProductItem.objects.filter(client=client)
        .exclude(status__in=['IN_REVIEW', 'REJECTED'])
        .select_related('mission')
        .order_by('-created_at', '-id')
    )
    payments = list(
        ShoppingPayment.objects.filter(client=client, mission__isnull=False)
        .select_related('mission')
        .prefetch_related('products')
        .order_by('-updated_at', '-created_at', '-id')
    )

    products_by_shopping = {}
    for product in products:
        shopping_id = product.mission_id
        if not shopping_id:
            continue
        products_by_shopping.setdefault(shopping_id, []).append(product)

    latest_payments_by_shopping = {}
    for payment in payments:
        shopping_id = payment.mission_id
        if not shopping_id or shopping_id in latest_payments_by_shopping:
            continue
        latest_payments_by_shopping[shopping_id] = payment

    shopping_ids = set(products_by_shopping.keys()) | set(latest_payments_by_shopping.keys())
    balance_total = 0
    for shopping_id in shopping_ids:
        latest_payment = latest_payments_by_shopping.get(shopping_id)
        selected_product_ids = set()
        payment_amount = 0
        discount_percentage = 0
        if latest_payment is not None:
            selected_product_ids = set(latest_payment.products.values_list('id', flat=True))
            payment_amount = float(latest_payment.amount or 0)
            discount_percentage = float(
                getattr(latest_payment.mission, 'discount_percentage', 0) or 0
            )
        elif products_by_shopping.get(shopping_id):
            mission = products_by_shopping[shopping_id][0].mission
            discount_percentage = float(
                getattr(mission, 'discount_percentage', 0) or 0
            )

        products_total = 0
        for product in products_by_shopping.get(shopping_id, []):
            product_status = str(product.status or '').upper()
            if product_status in PAYABLE_PRODUCT_STATUSES or product.id in selected_product_ids:
                products_total += get_discounted_product_amount(product, discount_percentage)

        balance_total += products_total - payment_amount
    return round(balance_total, 2)


def calculate_client_shopping_balance_snapshot(client, mission):
    if not client or not mission:
        return {
            'products_total': 0,
            'payment_amount': 0,
            'balance': 0,
            'global_balance': 0,
        }

    def get_effective_product_discount_percentage(product, discount_percentage=0):
        if not product:
            return 0
        if getattr(product, 'apply_discount', True) is False:
            return 0
        product_discount = float(getattr(product, 'discount_percentage', 0) or 0)
        uses_global = getattr(product, 'discount_uses_global', True) is not False
        if uses_global and float(discount_percentage or 0) > 0:
            return float(discount_percentage or 0)
        return product_discount

    def get_discounted_product_amount(product, discount_percentage=0):
        if not product:
            return 0
        effective_discount = get_effective_product_discount_percentage(product, discount_percentage)
        discount_multiplier = max(0, 1 - float(effective_discount or 0) / 100)
        charged_price = product.charged_price
        if charged_price is not None:
            return float(charged_price) * discount_multiplier
        real_price = product.real_price
        return float(real_price or 0)

    latest_payment = (
        ShoppingPayment.objects.filter(client=client, mission=mission)
        .prefetch_related('products')
        .order_by('-updated_at', '-created_at', '-id')
        .first()
    )
    selected_product_ids = set()
    payment_amount = 0
    if latest_payment is not None:
        selected_product_ids = set(latest_payment.products.values_list('id', flat=True))
        payment_amount = float(latest_payment.amount or 0)

    discount_percentage = float(getattr(mission, 'discount_percentage', 0) or 0)
    products_total = 0
    products = ProductItem.objects.filter(client=client, mission=mission).exclude(
        status__in=['IN_REVIEW', 'REJECTED'],
    )
    for product in products:
        product_status = str(product.status or '').upper()
        if product_status in PAYABLE_PRODUCT_STATUSES or product.id in selected_product_ids:
            products_total += get_discounted_product_amount(product, discount_percentage)

    payment_amount = round(payment_amount, 2)
    products_total = round(products_total, 2)
    return {
        'products_total': products_total,
        'payment_amount': payment_amount,
        'balance': round(products_total - payment_amount, 2),
        'global_balance': calculate_client_share_balance_total(client),
    }


def build_mission_client_balance_snapshots(mission):
    if not mission:
        return {}
    client_ids = set(mission.clients.values_list('id', flat=True))
    client_ids.update(
        ProductItem.objects.filter(mission=mission).values_list('client_id', flat=True)
    )
    client_ids.update(
        ShoppingPayment.objects.filter(mission=mission).values_list('client_id', flat=True)
    )
    snapshots = {}
    captured_at = timezone.now().isoformat()
    for client in Client.objects.filter(id__in=[client_id for client_id in client_ids if client_id]):
        snapshot = calculate_client_shopping_balance_snapshot(client, mission)
        snapshot['captured_at'] = captured_at
        snapshots[str(client.id)] = snapshot
    return snapshots


def deactivate_empty_client_share_links(client_id=None, mission_id=None):
    return


def deactivate_empty_shipment_share_links(shipment):
    if not shipment:
        return
    if shipment.products.exists():
        return
    ShipmentShareLink.objects.filter(
        shipment=shipment,
        is_active=True,
    ).update(is_active=False)


def product_has_any_shipment(product):
    if not product:
        return False
    return Shipment.objects.filter(
        Q(product_id=product.id) | Q(products__id=product.id)
    ).exists()


def validate_products_ready_for_shipment(products):
    invalid_products = [
        product
        for product in (products or [])
        if getattr(product, 'mission_id', None)
        and getattr(getattr(product, 'mission', None), 'status', None) != 'COMPLETED'
    ]
    if invalid_products:
        raise serializers.ValidationError(
            {
                'products': (
                    'Only products from completed shoppings can be added to a shipment.'
                )
            }
        )


def validate_products_not_assigned_to_other_shipments(products, shipment=None):
    products = list(products or [])
    if not products:
        return
    current_shipment_id = getattr(shipment, 'id', None)
    conflicting_product_ids = set(
        Shipment.objects.filter(products__in=products)
        .exclude(id=current_shipment_id)
        .values_list('products__id', flat=True)
    )
    conflicting_names = [
        str(getattr(product, 'name', '') or f'Product #{product.id}')
        for product in products
        if product.id in conflicting_product_ids
    ]
    if conflicting_names:
        raise serializers.ValidationError(
            {
                'products': (
                    'These products are already assigned to another shipment: '
                    + ', '.join(sorted(set(conflicting_names)))
                )
            }
        )


def mark_product_as_shipped(product):
    if not product:
        return
    if product.status != 'SHIPPED':
        product.shipment_previous_status = product.status
        product.status = 'SHIPPED'
        product.save(update_fields=['status', 'shipment_previous_status'])


def sync_detached_product_status(product):
    if not product:
        return
    if product_has_any_shipment(product):
        return
    previous_status = product.shipment_previous_status or 'ANNOTATED'
    if product.status != previous_status or product.shipment_previous_status:
        product.status = previous_status
        product.shipment_previous_status = None
        product.save(update_fields=['status', 'shipment_previous_status'])


def attach_products_to_shipment(shipment, products):
    if not shipment:
        return
    products = list({product.id: product for product in products}.values())
    validate_products_ready_for_shipment(products)
    validate_products_not_assigned_to_other_shipments(products, shipment=shipment)
    desired_ids = [product.id for product in products]
    current_ids = list(shipment.products.values_list('id', flat=True))
    remove_ids = [product_id for product_id in current_ids if product_id not in desired_ids]
    primary_product_id = desired_ids[0] if desired_ids else None
    if shipment.product_id in remove_ids:
        shipment.product_id = primary_product_id
        shipment.save(update_fields=['product'])
    if remove_ids:
        removed_products = list(ProductItem.objects.filter(id__in=remove_ids))
        shipment.products.remove(*remove_ids)
        for product in removed_products:
            sync_detached_product_status(product)
            broadcast_update('products', action='updated', object_id=product.id)
    if not desired_ids:
        deactivate_empty_shipment_share_links(shipment)
    for product in products:
        was_attached_to_this_shipment = product.id in current_ids
        shipment.products.add(product)
        if not was_attached_to_this_shipment:
            mark_product_as_shipped(product)
        broadcast_update('products', action='updated', object_id=product.id)
    mission_ids = list(
        {
            product.mission_id
            for product in products
            if getattr(product, 'mission_id', None)
        }
    )
    derived_mission_id = mission_ids[0] if len(mission_ids) == 1 else None
    update_fields = []
    if shipment.product_id != primary_product_id:
        shipment.product_id = primary_product_id
        update_fields.append('product')
    if shipment.mission_id != derived_mission_id:
        shipment.mission_id = derived_mission_id
        update_fields.append('mission')
    if update_fields:
        shipment.save(update_fields=update_fields)

def user_is_admin(user):
    try:
        return str(user.userprofile.role or '').upper() == 'BOTH'
    except Exception:
        return False


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def register_user(request):
    """
    Alta de usuarios desde Administracion. Solo un usuario con rol BOTH puede crear cuentas.
    Espera username, password, email y role (AV, PS, BOTH).
    """
    if not user_is_admin(request.user):
        return Response(
            {'error': 'No tienes permiso para crear usuarios.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    data = request.data
    username = data.get('username')
    password = data.get('password')
    email = data.get('email', '')
    role = data.get('role', 'AV')
    display_name = data.get('display_name', '')
    phone_country_code = data.get('phone_country_code', '+52')
    phone = data.get('phone', '')
    
    if not username or not password:
        return Response({'error': 'Please provide username and password'}, status=status.HTTP_400_BAD_REQUEST)
        
    if User.objects.filter(username=username).exists():
        return Response({'error': 'Username already exists'}, status=status.HTTP_400_BAD_REQUEST)

    role = str(role or 'AV').strip().upper()
    if role not in {'AV', 'PS', 'BOTH'}:
        return Response({'error': 'Invalid role.'}, status=status.HTTP_400_BAD_REQUEST)

    user = User.objects.create_user(username=username, email=email, password=password)
    UserProfile.objects.create(
        user=user,
        role=role,
        display_name=str(display_name or '').strip(),
        phone_country_code=f"+{normalize_digits(phone_country_code)[:4] or '52'}",
        phone=''.join(ch for ch in str(phone or '') if ch.isdigit()),
    )

    return Response(UserDirectorySerializer(user).data, status=status.HTTP_201_CREATED)

@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def me(request):
    """
    Devuelve los datos del usuario actual.
    """
    default_home_layout = {
        'left_width_percent': 62,
        'top_height': 232,
    }
    profile, _ = UserProfile.objects.get_or_create(
        user=request.user,
        defaults={'role': 'AV'},
    )
    if request.method == 'PATCH':
        update_fields = []
        display_name = request.data.get('display_name')
        if display_name is not None:
            normalized_display_name = str(display_name).strip()
            if profile.display_name != normalized_display_name:
                profile.display_name = normalized_display_name
                update_fields.append('display_name')
        phone = request.data.get('phone')
        if phone is not None:
            normalized_phone = str(phone).strip()
            if profile.phone != normalized_phone:
                profile.phone = normalized_phone
                update_fields.append('phone')
        waha_api_url = request.data.get('waha_api_url')
        if waha_api_url is not None:
            normalized_waha_api_url = str(waha_api_url).strip()
            if profile.waha_api_url != normalized_waha_api_url and not user_is_admin(request.user):
                return Response(
                    {'error': 'Solo un administrador puede cambiar la URL de WAHA.'},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if normalized_waha_api_url and not normalized_waha_api_url.lower().startswith(('http://', 'https://')):
                return Response(
                    {'error': 'WAHA API URL must start with http:// or https://.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if profile.waha_api_url != normalized_waha_api_url:
                profile.waha_api_url = normalized_waha_api_url
                update_fields.append('waha_api_url')
        waha_api_key = request.data.get('waha_api_key')
        if waha_api_key is not None:
            normalized_waha_api_key = str(waha_api_key).strip()
            if profile.waha_api_key != normalized_waha_api_key:
                profile.waha_api_key = normalized_waha_api_key
                update_fields.append('waha_api_key')
        waha_session = request.data.get('waha_session')
        if waha_session is not None:
            normalized_waha_session = str(waha_session).strip()
            if profile.waha_session != normalized_waha_session:
                profile.waha_session = normalized_waha_session
                update_fields.append('waha_session')
        phone_country_code = request.data.get('phone_country_code')
        if phone_country_code is not None:
            normalized_phone_country_code = normalize_digits(phone_country_code) or '52'
            normalized_phone_country_code = f'+{normalized_phone_country_code[:4]}'
            if profile.phone_country_code != normalized_phone_country_code:
                profile.phone_country_code = normalized_phone_country_code
                update_fields.append('phone_country_code')
        waha_phone_prefix = request.data.get('waha_phone_prefix')
        if waha_phone_prefix is not None:
            normalized_waha_phone_prefix = normalize_digits(waha_phone_prefix) or '521'
            if profile.waha_phone_prefix != normalized_waha_phone_prefix:
                profile.waha_phone_prefix = normalized_waha_phone_prefix
                update_fields.append('waha_phone_prefix')
        waha_chat_id_suffix = request.data.get('waha_chat_id_suffix')
        if waha_chat_id_suffix is not None:
            normalized_waha_chat_id_suffix = str(waha_chat_id_suffix).strip()
            if profile.waha_chat_id_suffix != normalized_waha_chat_id_suffix:
                profile.waha_chat_id_suffix = normalized_waha_chat_id_suffix
                update_fields.append('waha_chat_id_suffix')
        layout_mode = request.data.get('layout_mode')
        if layout_mode is not None:
            normalized_layout_mode = str(layout_mode).strip().upper()
            valid_layout_modes = {choice[0] for choice in LayoutMode.choices}
            if normalized_layout_mode not in valid_layout_modes:
                return Response(
                    {'error': 'Invalid layout mode.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if profile.layout_mode != normalized_layout_mode:
                profile.layout_mode = normalized_layout_mode
                update_fields.append('layout_mode')
        theme_mode = request.data.get('theme_mode')
        if theme_mode is not None:
            normalized_theme_mode = str(theme_mode).strip().upper()
            valid_theme_modes = {choice[0] for choice in ThemeMode.choices}
            if normalized_theme_mode not in valid_theme_modes:
                return Response(
                    {'error': 'Invalid theme mode.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if profile.theme_mode != normalized_theme_mode:
                profile.theme_mode = normalized_theme_mode
                update_fields.append('theme_mode')
        home_layout = request.data.get('home_layout')
        if home_layout is not None:
            if not isinstance(home_layout, dict):
                return Response(
                    {'error': 'Invalid home layout.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            base_home_layout = profile.home_layout or {}
            try:
                normalized_home_layout = {
                    'left_width_percent': int(
                        max(
                            44,
                            min(
                                72,
                                float(
                                    home_layout.get(
                                        'left_width_percent',
                                        base_home_layout.get(
                                            'left_width_percent',
                                            default_home_layout['left_width_percent'],
                                        ),
                                    ),
                                ),
                            ),
                        ),
                    ),
                    'top_height': int(
                        max(
                            188,
                            min(
                                360,
                                float(
                                    home_layout.get(
                                        'top_height',
                                        base_home_layout.get(
                                            'top_height',
                                            default_home_layout['top_height'],
                                        ),
                                    ),
                                ),
                            ),
                        ),
                    ),
                }
            except (TypeError, ValueError):
                return Response(
                    {'error': 'Invalid home layout.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if profile.home_layout != normalized_home_layout:
                profile.home_layout = normalized_home_layout
                update_fields.append('home_layout')
        if update_fields:
            profile.save(update_fields=update_fields)
    serializer = UserSerializer(request.user)
    return Response(serializer.data)


def _strip_html_text(value):
    cleaned = re.sub(r'<script[\s\S]*?</script>', ' ', str(value or ''), flags=re.IGNORECASE)
    cleaned = re.sub(r'<style[\s\S]*?</style>', ' ', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'<[^>]+>', ' ', cleaned)
    return re.sub(r'\s+', ' ', cleaned).strip()


def _format_waha_error_body(response_text, status_code=None):
    text = str(response_text or '').strip()
    if not text:
        return 'WAHA rechazo el mensaje.'
    try:
        payload = json.loads(text)
        if isinstance(payload, dict):
            message = payload.get('error') or payload.get('detail') or payload.get('message')
            if message:
                return str(message)
    except (TypeError, ValueError):
        pass
    if re.search(r'<!doctype html|<html[\s>]', text, flags=re.IGNORECASE):
        title_match = re.search(r'<title[^>]*>([\s\S]*?)</title>', text, flags=re.IGNORECASE)
        title = _strip_html_text(title_match.group(1)) if title_match else ''
        if status_code == 502 or re.search(r'bad gateway|502', title or text, flags=re.IGNORECASE):
            return 'WAHA respondio 502 Bad Gateway. Revisa que la URL configurada apunte a WAHA y que el servicio este en linea.'
        if title:
            return f'WAHA devolvio HTML en lugar de JSON: {title}'
        return 'WAHA devolvio una pagina HTML en lugar de JSON.'
    if len(text) > 500:
        return f'{text[:500].strip()}...'
    return text


def _send_waha_text_with_profile(profile, chat_id, text):
    api_url = str(profile.waha_api_url or '').strip()
    api_key = str(profile.waha_api_key or '').strip()
    session = str(profile.waha_session or '').strip()
    if not api_url or not session:
        raise ValueError('Configura WAHA API URL y session antes de enviar.')
    if not api_url.lower().startswith(('http://', 'https://')):
        raise ValueError('La URL de WAHA no es valida.')
    payload = {
        'session': session,
        'chatId': chat_id,
        'text': text,
    }
    headers = {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'personal-shopper/1.0 (+https://ps.servidorfs.com)',
    }
    if api_key:
        headers['X-Api-Key'] = api_key
    outbound_request = urllib_request.Request(
        api_url,
        data=json.dumps(payload).encode('utf-8'),
        headers=headers,
        method='POST',
    )
    with urllib_request.urlopen(outbound_request, timeout=20) as response:
        response_text = response.read().decode('utf-8', errors='replace')
        response_payload = None
        if response_text:
            try:
                response_payload = json.loads(response_text)
            except json.JSONDecodeError:
                response_payload = response_text
        return {
            'ok': True,
            'chat_id': chat_id,
            'status_code': response.status,
            'response': response_payload,
        }


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def send_waha_text(request):
    profile, _ = UserProfile.objects.get_or_create(
        user=request.user,
        defaults={'role': 'AV'},
    )
    api_url = str(profile.waha_api_url or '').strip()
    api_key = str(profile.waha_api_key or '').strip()
    session = str(profile.waha_session or '').strip()
    if not api_url or not session:
        return Response(
            {
                'error': 'Configura WAHA API URL y session antes de enviar.',
                'detail': 'Configura WAHA API URL y session antes de enviar.',
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not api_url.lower().startswith(('http://', 'https://')):
        return Response(
            {
                'error': 'La URL de WAHA no es valida.',
                'detail': 'La URL de WAHA no es valida.',
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    text = str(request.data.get('text') or '').strip()
    if not text:
        return Response(
            {
                'error': 'El mensaje esta vacio.',
                'detail': 'El mensaje esta vacio.',
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    if 'warehouse_client_id' in request.data:
        try:
            client_id = int(request.data['warehouse_client_id'])
        except (TypeError, ValueError):
            return Response({'detail': 'Cliente inválido.'}, status=status.HTTP_400_BAD_REQUEST)
        client = get_object_or_404(Client, pk=client_id)
        chat_id = warehouse_reminders.chat_id_for(client, profile)
        if not chat_id:
            return Response({'detail': 'El cliente no tiene un teléfono válido.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            sent = warehouse_reminders.deliver(
                client.id, lambda: _send_waha_text_with_profile(profile, chat_id, text)
            )
        except Exception:
            return Response(
                {'detail': 'El envío requiere revisión. Consulta WhatsApp antes de volver a intentar.'},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        if not sent:
            return Response({'detail': 'Ya existe un registro para este recordatorio.'}, status=status.HTTP_409_CONFLICT)
        broadcast_update('clients', action='updated', object_id=client.id)
        return Response({'ok': True, 'warehouse_reminder_status': warehouse_reminders.SENT})

    shipment = None
    if 'shipment_id' in request.data and request.data['shipment_id'] not in (None, ''):
        try:
            shipment_id = int(request.data['shipment_id'])
        except (TypeError, ValueError):
            return Response(
                {
                    'error': 'Envio invalido.',
                    'detail': 'Envio invalido.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        shipment = get_object_or_404(Shipment, pk=shipment_id)

    raw_chat_id = str(request.data.get('chat_id') or '').strip()
    if raw_chat_id:
        chat_id = raw_chat_id
    else:
        phone = normalize_digits(request.data.get('phone'))
        if not phone:
            return Response(
                {
                    'error': 'El cliente no tiene telefono configurado.',
                    'detail': 'El cliente no tiene telefono configurado.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        country_code = normalize_digits(
            request.data.get('phone_country_code')
            or profile.phone_country_code
            or '52'
        ) or '52'
        suffix = str(profile.waha_chat_id_suffix or '@c.us').strip() or '@c.us'
        chat_digits = phone if country_code and phone.startswith(country_code) else f'{country_code}{phone}'
        chat_id = f'{chat_digits}{suffix}'
    try:
        result = _send_waha_text_with_profile(profile, chat_id, text)
        if shipment is not None and result.get('ok') is True:
            sent_at = timezone.now()
            Shipment.objects.filter(pk=shipment.pk).update(whatsapp_sent_at=sent_at)
            broadcast_update('shipments', action='updated', object_id=shipment.id)
            result = {
                **result,
                'shipment_id': shipment.id,
                'whatsapp_sent_at': sent_at.isoformat(),
            }
        return Response(result)
    except urllib_error.HTTPError as exc:
        response_text = exc.read().decode('utf-8', errors='replace')
        message = _format_waha_error_body(response_text, exc.code)
        return Response(
            {
                'error': message,
                'detail': message,
                'status_code': exc.code,
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except urllib_error.URLError as exc:
        return Response(
            {
                'error': f'No se pudo conectar con WAHA: {exc.reason}',
                'detail': f'No se pudo conectar con WAHA: {exc.reason}',
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except Exception as exc:
        return Response(
            {
                'error': f'No se pudo enviar el mensaje: {exc}',
                'detail': f'No se pudo enviar el mensaje: {exc}',
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_users(request):
    queryset = User.objects.select_related('userprofile').order_by('username')
    serializer = UserDirectorySerializer(queryset, many=True)
    return Response(serializer.data)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def user_detail(request, user_id):
    target_user = get_object_or_404(User.objects.select_related('userprofile'), id=user_id)
    is_admin = user_is_admin(request.user)
    if not is_admin and request.user.id != target_user.id:
        return Response(
            {'error': 'No tienes permiso para editar otros usuarios.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    if request.method == 'DELETE':
        if request.user.id == target_user.id:
            return Response(
                {'error': 'No puedes eliminar tu propio usuario desde aqui.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target_user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    # El propio usuario recibe su perfil completo (la pantalla lo usa para WhatsApp);
    # de los demas solo se entrega el directorio sin configuracion privada.
    response_serializer = UserSerializer if request.user.id == target_user.id else UserDirectorySerializer
    if request.method == 'GET':
        return Response(response_serializer(target_user).data)
    data = request.data
    if not is_admin:
        # Un usuario sin rol de administrador no puede cambiar su propio rol ni reactivarse.
        data = {key: value for key, value in request.data.items() if key not in {'role', 'is_active'}}
    serializer = UserManageSerializer(target_user, data=data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(response_serializer(target_user).data)


def touch_store_recommendation(user, store):
    if not user or not store:
        return None
    recommendation, created = StoreRecommendation.objects.get_or_create(
        user=user,
        store=store,
        defaults={'times_used': 1},
    )
    if not created:
        StoreRecommendation.objects.filter(id=recommendation.id).update(
            times_used=F('times_used') + 1,
            last_used_at=timezone.now(),
        )
    return recommendation


def normalize_shipping_carrier_name(name):
    return " ".join(str(name or "").strip().split()).lower()


def touch_shipping_carrier_recommendation(user, carrier_name):
    cleaned_name = " ".join(str(carrier_name or "").strip().split())
    normalized_name = normalize_shipping_carrier_name(cleaned_name)
    if not user or not normalized_name:
        return None
    recommendation, created = ShippingCarrierRecommendation.objects.get_or_create(
        user=user,
        normalized_name=normalized_name,
        defaults={'name': cleaned_name, 'times_used': 1},
    )
    if not created:
        ShippingCarrierRecommendation.objects.filter(id=recommendation.id).update(
            name=cleaned_name,
            times_used=F('times_used') + 1,
            last_used_at=timezone.now(),
        )
    return recommendation


def sync_shipment_shipping_address(shipment, validated_data=None):
    if not shipment or not shipment.client_id:
        return False
    client = shipment.client
    explicit_address = (
        validated_data is not None and 'shipping_address' in validated_data
    )
    primary_address = str(getattr(client, 'shipping_address', '') or '').strip()
    next_address = str(shipment.shipping_address or '').strip() if explicit_address else primary_address
    normalized_address = next_address or primary_address
    client_updated = False
    current_extra_addresses = list(getattr(client, 'shipping_addresses', []) or [])
    normalized_extra_addresses = []
    seen = {primary_address.casefold()} if primary_address else set()
    for entry in current_extra_addresses:
        text = str(entry or '').strip()
        if not text:
            continue
        key = text.casefold()
        if key in seen:
            continue
        seen.add(key)
        normalized_extra_addresses.append(text)
    update_fields = []
    if explicit_address and normalized_address:
        if not primary_address:
            client.shipping_address = normalized_address
            primary_address = normalized_address
            client_updated = True
            update_fields.append('shipping_address')
        elif normalized_address.casefold() != primary_address.casefold():
            key = normalized_address.casefold()
            if key not in seen:
                normalized_extra_addresses.append(normalized_address)
                seen.add(key)
                client_updated = True
    if normalized_extra_addresses != list(getattr(client, 'shipping_addresses', []) or []):
        client.shipping_addresses = normalized_extra_addresses
        client_updated = True
        update_fields.append('shipping_addresses')
    if update_fields:
        client.save(update_fields=update_fields)
    if str(shipment.shipping_address or '').strip() != normalized_address:
        shipment.shipping_address = normalized_address
        shipment.save(update_fields=['shipping_address'])
    return client_updated


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def store_recommendations(request):
    queryset = (
        StoreRecommendation.objects.select_related('store')
        .filter(user=request.user)
        .order_by('-last_used_at', '-times_used', 'store__name')
    )
    serializer = StoreRecommendationSerializer(queryset, many=True)
    return Response(serializer.data)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_store_recommendation(request, recommendation_id):
    deleted, _ = StoreRecommendation.objects.filter(
        id=recommendation_id,
        user=request.user,
    ).delete()
    if deleted == 0:
        return Response(
            {'error': 'Store recommendation not found.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def shipping_carrier_recommendations(request):
    queryset = (
        ShippingCarrierRecommendation.objects.filter(user=request.user)
        .order_by('-last_used_at', '-times_used', 'name')
    )
    serializer = ShippingCarrierRecommendationSerializer(queryset, many=True)
    return Response(serializer.data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def unread_review_summary(request):
    mission_id = get_shopping_query_param(request)
    queryset = ProductReview.objects.select_related(
        'product', 'product__client'
    ).prefetch_related(
        'messages',
    ).exclude(product_id__isnull=True)
    if mission_id:
        queryset = queryset.filter(product__mission_id=mission_id)
    else:
        queryset = queryset.filter(product__mission__status__in=['ACTIVE', 'PAUSED'])
    latest_by_product = {}
    for review in queryset:
        product_id = review.product_id
        if not product_id:
            continue
        latest_message = None
        for message in review.messages.all():
            if latest_message is None:
                latest_message = message
                continue
            if (
                message.created_at > latest_message.created_at
                or (
                    message.created_at == latest_message.created_at
                    and message.id > latest_message.id
                )
            ):
                latest_message = message
        if latest_message is None:
            continue
        current = latest_by_product.get(product_id)
        if current is None:
            latest_by_product[product_id] = (review, latest_message)
            continue
        _, current_message = current
        if (
            latest_message.created_at > current_message.created_at
            or (
                latest_message.created_at == current_message.created_at
                and latest_message.id > current_message.id
            )
        ):
            latest_by_product[product_id] = (review, latest_message)
    read_state_map = {
        state.product_id: state.last_seen_message_id
        for state in ProductReviewReadState.objects.filter(
            user=request.user,
            product_id__in=list(latest_by_product.keys()),
        )
    }
    by_client = defaultdict(lambda: {'product_ids': [], 'latest_activity_at': None})
    for product_id, (review, latest_message) in latest_by_product.items():
        last_seen_message_id = read_state_map.get(product_id)
        if last_seen_message_id and last_seen_message_id >= latest_message.id:
            continue
        client_id = getattr(review.product, 'client_id', None)
        if not client_id:
            continue
        by_client[client_id]['product_ids'].append(product_id)
        latest_iso = latest_message.created_at.isoformat()
        if (
            by_client[client_id]['latest_activity_at'] is None
            or latest_iso > by_client[client_id]['latest_activity_at']
        ):
            by_client[client_id]['latest_activity_at'] = latest_iso
    return Response({
        str(client_id): value
        for client_id, value in by_client.items()
    })


def get_or_create_client_history_link(client, user):
    share_link = (
        ClientHistoryShareLink.objects.filter(client=client)
        .order_by('-is_active', '-created_at', '-id')
        .first()
    )
    raw_token = ''
    if share_link:
        raw_token = str(share_link.public_token or '').strip()
        if not raw_token:
            raw_token = secrets.token_urlsafe(32)
            share_link.token_hash = hash_share_token(raw_token)
        share_link.public_token = raw_token
        share_link.is_active = True
        if not share_link.created_by_id:
            share_link.created_by = user
        share_link.save(
            update_fields=[
                'public_token',
                'token_hash',
                'is_active',
                'created_by',
            ],
        )
        ClientHistoryShareLink.objects.filter(
            client=client,
            is_active=True,
        ).exclude(id=share_link.id).update(is_active=False)
    else:
        raw_token = secrets.token_urlsafe(32)
        share_link = ClientHistoryShareLink.objects.create(
            client=client,
            public_token=raw_token,
            token_hash=hash_share_token(raw_token),
            created_by=user,
        )
    return share_link, raw_token


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_client_mission_share_link(request):
    client_id = request.data.get('client')
    if not client_id:
        return Response(
            {'error': 'client is required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    client = Client.objects.filter(id=client_id).first()
    if not client:
        return Response(
            {'error': 'Client not found.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    share_link, raw_token = get_or_create_client_history_link(client, request.user)
    long_url = build_public_client_share_url(request, raw_token)
    focus_shipment_id = None
    raw_focus = request.data.get('focus_shipment_id')
    if raw_focus not in (None, ''):
        try:
            parsed_shipment_id = int(raw_focus)
            if parsed_shipment_id > 0:
                focus_shipment_id = parsed_shipment_id
        except (TypeError, ValueError):
            focus_shipment_id = None
    if focus_shipment_id is not None:
        separator = '&' if '?' in long_url else '?'
        long_url = f'{long_url}{separator}focus_shipment_id={focus_shipment_id}'
        description = f'PS Envio #{focus_shipment_id} - {client.name}'.strip(' -')
    else:
        description = f'PS Historial - {client.name}'.strip(' -')
    short_url = shorten_share_url(
        long_url,
        shipment_id=focus_shipment_id,
        description=description,
    )
    serializer = ClientHistoryShareLinkSerializer(share_link)
    return Response(
        {
            'share_url': short_url,
            'long_share_url': long_url,
            'shortened': short_url != long_url,
            'share_path': f'/share/client/{raw_token}/',
            'link': serializer.data,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_shipment_share_link(request):
    shipment_id = request.data.get('shipment')
    if not shipment_id:
        return Response(
            {'error': 'Shipment is required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    shipment = (
        Shipment.objects.select_related('client')
        .prefetch_related('products')
        .filter(id=shipment_id)
        .first()
    )
    if not shipment:
        return Response(
            {'error': 'Shipment not found.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    if not shipment.products.exists():
        return Response(
            {'error': 'This shipment has no products to share.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    ShipmentShareLink.objects.filter(
        shipment=shipment,
        is_active=True,
    ).update(is_active=False)
    raw_token = secrets.token_urlsafe(32)
    share_link = ShipmentShareLink.objects.create(
        shipment=shipment,
        token_hash=hash_share_token(raw_token),
        created_by=request.user,
    )
    serializer = ShipmentShareLinkSerializer(share_link)
    return Response(
        {
            'share_url': build_public_shipment_share_url(request, raw_token),
            'share_path': f'/share/shipment/{raw_token}/',
            'link': serializer.data,
        },
        status=status.HTTP_201_CREATED,
    )


def clean_client_display_name(raw_name):
    name = re.sub(r'\d+', '', str(raw_name or '')).strip(' #.:_-–—()')
    return ' '.join(name.split())


def _encode_html_header(text):
    return html.escape(str(text or ''), quote=True).encode('ascii', 'xmlcharrefreplace').decode('ascii')


@api_view(['GET', 'HEAD'])
@permission_classes([AllowAny])
def public_share_meta_view(request):
    """Lightweight read-only metadata subrequest for nginx auth_request on /share/* pages.

    Always returns HTTP 200 with ASCII-safe HTML-encoded headers so link previews
    (WhatsApp, iMessage, Telegram, browsers) show 'Historial de <Nombre>' without numbers.
    """
    title = 'Historial'
    description = 'Revisa tus compras y envíos'
    try:
        raw_uri = request.META.get('HTTP_X_ORIGINAL_URI') or request.query_params.get('uri') or ''
        parsed = urllib_parse.urlsplit(str(raw_uri))
        match = re.match(r'^/share/(client|shipment)/([^/]+)/?$', parsed.path or '', flags=re.IGNORECASE)
        if match:
            share_type = match.group(1).lower()
            token = urllib_parse.unquote(match.group(2))
            query_params = urllib_parse.parse_qs(parsed.query)
            if share_type == 'shipment' or query_params.get('focus_shipment_id') or query_params.get('shipment'):
                description = 'Revisa los productos de tu envío'
            token_hash = hash_share_token(token)
            client_name = ''
            if share_type == 'client':
                share_link = (
                    ClientHistoryShareLink.objects.select_related('client')
                    .only('id', 'expires_at', 'client__name')
                    .filter(Q(public_token=token) | Q(token_hash=token_hash), is_active=True)
                    .first()
                )
                if share_link and not share_link.is_expired and share_link.client:
                    client_name = share_link.client.name
            else:
                share_link = (
                    ShipmentShareLink.objects.select_related('shipment__client')
                    .only('id', 'expires_at', 'shipment__client__name')
                    .filter(token_hash=token_hash, is_active=True)
                    .first()
                )
                if share_link and not share_link.is_expired and share_link.shipment and share_link.shipment.client:
                    client_name = share_link.shipment.client.name
            clean_name = clean_client_display_name(client_name)
            if clean_name:
                title = f'Historial de {clean_name}'
    except Exception:
        pass
    response = Response(status=status.HTTP_200_OK)
    response['X-Share-Title'] = _encode_html_header(title)
    response['X-Share-Description'] = _encode_html_header(description)
    response['Cache-Control'] = 'no-store'
    return response


@api_view(['GET'])
@permission_classes([AllowAny])
def public_client_mission_share_view(request, token):
    token_hash = hash_share_token(token)
    share_link = (
        ClientHistoryShareLink.objects.select_related('client')
        .filter(Q(public_token=token) | Q(token_hash=token_hash), is_active=True)
        .first()
    )
    if not share_link or share_link.is_expired:
        raise Http404('Shared link not found.')
    products = ProductItem.objects.filter(
        client=share_link.client,
    ).select_related(
        'shipment', 'mission', 'store'
    ).prefetch_related(
        'shipments'
    ).order_by('-created_at', '-id')
    shipments = Shipment.objects.filter(
        client=share_link.client,
    ).prefetch_related('products', 'evidence').order_by('-updated_at', '-id')
    share_link.last_accessed_at = timezone.now()
    share_link.save(update_fields=['last_accessed_at'])
    serializer = ClientMissionShareProductSerializer(products, many=True)
    shipment_serializer = ShipmentSerializer(shipments, many=True)
    total = sum(float(product.charged_price or 0) for product in products)
    return Response(
        {
            'share_type': 'client_history',
            'client_name': share_link.client.name,
            'products': [public_product_payload(item) for item in serializer.data],
            'receipts': [],
            'shipments': [public_shipment_payload(item) for item in shipment_serializer.data],
            'client_credit': calculate_client_credit_total(share_link.client),
            'client_balance': calculate_client_share_balance_total(share_link.client),
            'total': total,
        }
    )


@api_view(['POST'])
@permission_classes([AllowAny])
def public_client_build_shipment_view(request, token):
    token_hash = hash_share_token(token)
    share_link = (
        ClientHistoryShareLink.objects.select_related('client', 'created_by')
        .filter(Q(public_token=token) | Q(token_hash=token_hash), is_active=True)
        .first()
    )
    if not share_link or share_link.is_expired:
        raise Http404('Shared link not found.')

    raw_product_ids = request.data.get('products') or []
    if not isinstance(raw_product_ids, list):
        return Response(
            {'error': 'Products must be provided as a list.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    cleaned_ids = []
    seen_ids = set()
    for product_id in raw_product_ids:
        try:
            parsed_id = int(product_id)
        except (TypeError, ValueError):
            continue
        if parsed_id in seen_ids:
            continue
        seen_ids.add(parsed_id)
        cleaned_ids.append(parsed_id)

    if not cleaned_ids:
        return Response(
            {'error': 'Select at least one product to build a shipment.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    products = list(
        ProductItem.objects.filter(
            id__in=cleaned_ids,
            client=share_link.client,
        ).select_related('mission', 'client')
    )
    product_map = {product.id: product for product in products}
    ordered_products = [product_map[product_id] for product_id in cleaned_ids if product_id in product_map]

    if len(ordered_products) != len(cleaned_ids):
        return Response(
            {'error': 'One or more selected products were not found.'},
            status=status.HTTP_404_NOT_FOUND,
        )

    invalid_status_products = [
        product.id
        for product in ordered_products
        if str(product.status or '').upper() != 'ANNOTATED'
    ]
    if invalid_status_products:
        return Response(
            {'error': 'Only annotated products can be added to a new shipment.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    already_assigned_products = [
        product.id
        for product in ordered_products
        if product.shipments.exists() or getattr(product, 'shipment_id', None)
    ]
    if already_assigned_products:
        return Response(
            {'error': 'One or more selected products are already assigned to a shipment.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        shipment = Shipment.objects.create(
            client=share_link.client,
            mission=None,
            product=None,
            carrier='',
            tracking_number='',
            shipping_address=share_link.client.shipping_address or '',
            status=Shipment.Status.PENDING,
            created_by=share_link.created_by if share_link.created_by_id else None,
        )
        attach_products_to_shipment(shipment, ordered_products)
        shipment.refresh_from_db()

    share_link.last_accessed_at = timezone.now()
    share_link.save(update_fields=['last_accessed_at'])
    broadcast_update('shipments', action='created', object_id=shipment.id)
    broadcast_update('clients', action='updated', object_id=share_link.client_id)

    return Response(
        {
            'message': 'Shipment created successfully.',
            'shipment': public_shipment_payload(ShipmentSerializer(shipment, context={'request': request}).data),
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(['GET'])
@permission_classes([AllowAny])
def public_shipment_share_view(request, token):
    token_hash = hash_share_token(token)
    share_link = (
        ShipmentShareLink.objects.select_related(
            'shipment',
            'shipment__client',
        )
        .prefetch_related(
            'shipment__products',
        )
        .filter(token_hash=token_hash, is_active=True)
        .first()
    )
    if not share_link or share_link.is_expired:
        raise Http404('Shared link not found.')
    shipment = share_link.shipment
    products = shipment.products.all().order_by('created_at', 'id')
    if not products.exists():
        share_link.is_active = False
        share_link.save(update_fields=['is_active'])
        raise Http404('Shared link not found.')
    share_link.last_accessed_at = timezone.now()
    share_link.save(update_fields=['last_accessed_at'])
    products = ProductItem.objects.filter(
        client=shipment.client,
    ).select_related(
        'shipment', 'mission', 'store'
    ).prefetch_related(
        'shipments'
    ).order_by('-created_at', '-id')
    receipts = Receipt.objects.filter(
        client=shipment.client,
    ).order_by('-uploaded_at', '-id')
    shipments = Shipment.objects.filter(
        client=shipment.client,
    ).prefetch_related('products', 'evidence').order_by('-updated_at', '-id')
    serializer = ClientMissionShareProductSerializer(products, many=True)
    receipt_serializer = PublicClientReceiptSerializer(receipts, many=True)
    shipment_serializer = ShipmentSerializer(shipments, many=True)
    total = sum(float(product.charged_price or 0) for product in products)
    return Response(
        {
            'share_type': 'shipment_history',
            'client_name': shipment.client.name,
            'products': [public_product_payload(item) for item in serializer.data],
            'receipts': [public_receipt_payload(item) for item in receipt_serializer.data],
            'shipments': [public_shipment_payload(item) for item in shipment_serializer.data],
            'focus_shipment_id': shipment.id,
            'client_credit': calculate_client_credit_total(shipment.client),
            'total': total,
        }
    )

class MissionViewSet(viewsets.ModelViewSet):
    serializer_class = MissionSerializer
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.action == 'list':
            return MissionListSerializer
        if self.action == 'retrieve':
            return MissionDetailSerializer
        return MissionSerializer

    def get_queryset(self):
        queryset = (
            Mission.objects.select_related('store', 'payer', 'shopper')
            .prefetch_related(
                'clients',
                Prefetch('products', queryset=get_product_nested_queryset()),
            )
            .all()
            .order_by('-start_time')
        )
        if self.action == 'list':
            queryset = filter_by_requested_ids(queryset, self.request)
        return queryset

    def perform_create(self, serializer):
        store = serializer.validated_data.get('store')
        mission_name = serializer.validated_data.get('name') or (store.name if store else None)
        payer = serializer.validated_data.get('payer') or self.request.user
        mission = serializer.save(
            shopper=self.request.user,
            payer=payer,
            name=mission_name,
        )
        touch_store_recommendation(self.request.user, store)
        # <-------- seccion 8: notificar cambios de shoppings
        broadcast_shopping_update(action='created', object_id=mission.id)

    def perform_update(self, serializer):
        previous_status = serializer.instance.status
        previous_store_id = serializer.instance.store_id
        store = serializer.validated_data.get('store', serializer.instance.store)
        mission_name = serializer.validated_data.get('name')
        if not mission_name and store:
            mission_name = store.name
        elif mission_name is None:
            mission_name = serializer.instance.name
        mission = serializer.save(name=mission_name)
        if store and mission.store_id != previous_store_id:
            touch_store_recommendation(self.request.user, store)
        if mission.status == 'COMPLETED':
            update_fields = []
            if not mission.end_time:
                mission.end_time = timezone.now()
                update_fields.append('end_time')
            if previous_status != 'COMPLETED':
                mission.client_balance_snapshots = build_mission_client_balance_snapshots(mission)
                update_fields.append('client_balance_snapshots')
            if update_fields:
                mission.save(update_fields=update_fields)
            # Only release clients that are no longer linked to any open shopping.
            for client in mission.clients.all():
                still_used_elsewhere = client.missions_history.filter(
                    status__in=['ACTIVE', 'PAUSED'],
                ).exclude(id=mission.id).exists()
                if not still_used_elsewhere and str(client.status or '').strip().lower() == 'active':
                    client.status = 'Pending'
                    client.save(update_fields=['status'])
            # <-------- seccion 9: limpiar productos rechazados al cerrar shopping
            if previous_status != 'COMPLETED':
                ProductItem.objects.filter(
                    mission=mission,
                    status='REJECTED',
                ).delete()
                broadcast_update('products', action='updated')
            # <-------- seccion 8: cambios masivos en clientes
            broadcast_update('clients', action='updated')
        # <-------- seccion 8: notificar cambios de shoppings
        broadcast_shopping_update(action='updated', object_id=mission.id)

    def perform_destroy(self, instance):
        mission_id = instance.id
        # Evita basura cuando se elimina un shopping historico.
        ProductItem.objects.filter(mission=instance, status='REJECTED').delete()
        super().perform_destroy(instance)
        # <-------- seccion 8: notificar borrado de shoppings
        broadcast_shopping_update(action='deleted', object_id=mission_id)

    # <-------- seccion 9: subir ticket de tienda para todo el shopping
    @action(
        detail=True,
        methods=['post'],
        url_path='upload-ticket',
        parser_classes=[MultiPartParser, FormParser],
    )
    def upload_ticket(self, request, pk=None):
        mission = self.get_object()
        image_file = request.FILES.get('image') or request.FILES.get('ticket')
        if not image_file:
            return Response(
                {'error': 'No ticket image provided.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        products = ProductItem.objects.filter(mission=mission).select_related('client')
        if not products.exists():
            return Response(
                {'error': 'Shopping has no products to link.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        image_bytes = image_file.read()
        if not image_bytes:
            return Response(
                {'error': 'Ticket image is empty.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Keep a shopping-level ticket preview.
        mission.ticket_image.save(image_file.name, ContentFile(image_bytes), save=False)
        mission.save(update_fields=['ticket_image'])

        client_ids = sorted(set(products.values_list('client_id', flat=True)))
        linked_products = 0
        created_receipts = 0

        for client_id in client_ids:
            client = Client.objects.filter(id=client_id).first()
            if not client:
                continue
            receipt = Receipt(
                client=client,
                uploaded_by=request.user,
                tax_percentage=mission.tax_percentage,
            )
            receipt.image.save(image_file.name, ContentFile(image_bytes), save=False)
            receipt.save()
            linked_products += ProductItem.objects.filter(
                mission=mission,
                client_id=client_id,
            ).update(receipt=receipt)
            created_receipts += 1

        broadcast_shopping_update(action='updated', object_id=mission.id)
        broadcast_update('receipts', action='updated')
        broadcast_update('products', action='updated')
        broadcast_update('clients', action='updated')

        return Response(
            {
                'message': 'Shopping ticket uploaded and linked.',
                'mission_id': mission.id,
                'shopping_id': mission.id,
                'receipts_created': created_receipts,
                'products_linked': linked_products,
            },
            status=status.HTTP_200_OK,
        )

class StoreViewSet(viewsets.ModelViewSet):
    queryset = Store.objects.all().order_by('name')
    serializer_class = StoreSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        store = serializer.save(created_by=self.request.user)
        # <-------- seccion 8: notificar cambios de tiendas
        broadcast_update('stores', action='created', object_id=store.id)

    def perform_update(self, serializer):
        store = serializer.save()
        broadcast_update('stores', action='updated', object_id=store.id)

    def perform_destroy(self, instance):
        store_id = instance.id
        super().perform_destroy(instance)
        broadcast_update('stores', action='deleted', object_id=store_id)

class RequestViewSet(viewsets.ModelViewSet):
    serializer_class = RequestSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        queryset = Request.objects.select_related(
            'created_by', 'client', 'mission', 'product'
        ).all().order_by('-updated_at')
        mission_id = get_shopping_query_param(self.request)
        client_id = self.request.query_params.get('client')
        status_value = self.request.query_params.get('status')
        if mission_id:
            queryset = queryset.filter(mission_id=mission_id)
        if client_id:
            queryset = queryset.filter(client_id=client_id)
        if status_value:
            queryset = queryset.filter(status=status_value)
        return queryset

    def perform_create(self, serializer):
        mission_id = get_shopping_data_value(self.request)
        mission_obj = None
        if mission_id not in [None, '', 'null']:
            mission_obj = Mission.objects.filter(id=mission_id).first()
            if mission_obj and mission_obj.status not in ['ACTIVE', 'PAUSED']:
                mission_obj = None

        request_obj = serializer.save(
            created_by=self.request.user,
            mission=mission_obj,
        )
        broadcast_update('requests', action='created', object_id=request_obj.id)

    def perform_update(self, serializer):
        request_obj = serializer.save()
        broadcast_update('requests', action='updated', object_id=request_obj.id)

    def perform_destroy(self, instance):
        request_id = instance.id
        super().perform_destroy(instance)
        broadcast_update('requests', action='deleted', object_id=request_id)

    @action(detail=False, methods=['post'], url_path='cleanup')
    def cleanup(self, request):
        limit = timezone.now() - timedelta(days=30)
        # Limpiar peticiones PENDING con más de 30 días
        deleted_count, _ = Request.objects.filter(status='PENDING', created_at__lt=limit).delete()
        if deleted_count > 0:
            broadcast_update('requests', action='deleted')
        return Response({'message': f'{deleted_count} peticiones antiguas borradas'})


# <-------- seccion 7: endpoints de revision de productos
class ProductReviewViewSet(viewsets.ModelViewSet):
    serializer_class = ProductReviewSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        queryset = ProductReview.objects.select_related(
            'product', 'requested_by'
        ).prefetch_related(
            'alternatives',
            'messages__attachments',
            'messages__sender__userprofile',
        ).all().order_by('-updated_at')
        product_id = self.request.query_params.get('product')
        client_id = self.request.query_params.get('client')
        mission_id = get_shopping_query_param(self.request)
        status_value = self.request.query_params.get('status')
        if product_id:
            queryset = queryset.filter(product_id=product_id)
        if client_id:
            queryset = queryset.filter(product__client_id=client_id)
        if mission_id:
            queryset = queryset.filter(product__mission_id=mission_id)
        if status_value:
            queryset = queryset.filter(status=status_value)
        return queryset

    def get_serializer_context(self):
        context = super().get_serializer_context()
        user = getattr(self.request, 'user', None)
        if not user or not user.is_authenticated:
            return context
        product_ids = list(
            self.get_queryset()
            .exclude(product_id__isnull=True)
            .values_list('product_id', flat=True)
            .distinct()
        )
        if not product_ids:
            context['review_read_state_map'] = {}
            return context
        context['review_read_state_map'] = {
            state.product_id: state
            for state in ProductReviewReadState.objects.select_related(
                'last_seen_message'
            ).filter(user=user, product_id__in=product_ids)
        }
        return context

    def perform_create(self, serializer):
        review = serializer.save(requested_by=self.request.user)
        if review.product:
            review.product.status = 'IN_REVIEW'
            review.product.save(update_fields=['status'])
            broadcast_update('products', action='updated')
        # <-------- seccion 8: notificar cambios de revisiones
        broadcast_update('reviews', action='created', object_id=review.id)

    def perform_update(self, serializer):
        review = serializer.save()
        broadcast_update('reviews', action='updated', object_id=review.id)

    def perform_destroy(self, instance):
        review_id = instance.id
        product = getattr(instance, 'product', None)
        scope_clients = [product.client_id] if product is not None and product.client_id else []
        scope_shoppings = [product.mission_id] if product is not None and product.mission_id else []
        super().perform_destroy(instance)
        broadcast_update('reviews', action='deleted', object_id=review_id, client_ids=scope_clients, shopping_ids=scope_shoppings)

    # <-------- seccion 7: PS confirma existencia
    @action(detail=True, methods=['post'])
    def confirm(self, request, pk=None):
        review = self.get_object()
        review.status = 'CONFIRMED'
        response_note = request.data.get('ps_response')
        if response_note is not None:
            review.ps_response = response_note
        review.save()
        if review.product:
            review.product.status = 'ANNOTATED'
            review.product.save(update_fields=['status'])
            broadcast_update('products', action='updated')
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    # <-------- seccion 7: PS marca sin existencia
    @action(detail=True, methods=['post'], url_path='no-stock')
    def no_stock(self, request, pk=None):
        review = self.get_object()
        review.status = 'NO_STOCK'
        response_note = request.data.get('ps_response')
        if response_note is not None:
            review.ps_response = response_note
        review.save()
        if review.product:
            review.product.status = 'REJECTED'
            review.product.save(update_fields=['status'])
            broadcast_update('products', action='updated')
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    # <-------- seccion 7: PS envia alternativas con fotos
    @action(
        detail=True,
        methods=['post'],
        url_path='send-alternative',
        parser_classes=[MultiPartParser, FormParser],
    )
    def send_alternative(self, request, pk=None):
        review = self.get_object()
        images = request.FILES.getlist('images')
        single_image = request.FILES.get('image')
        if single_image and not images:
            images = [single_image]
        if not images:
            return Response(
                {'error': 'At least one image is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        descriptions = request.data.getlist('descriptions')
        fallback_description = request.data.get('description', '')
        for idx, image_obj in enumerate(images):
            description = (
                descriptions[idx]
                if idx < len(descriptions)
                else fallback_description
            )
            ReviewAlternative.objects.create(
                review=review,
                image=image_obj,
                description=description,
            )

        review.status = 'ALTERNATIVE_SENT'
        response_note = request.data.get('ps_response')
        if response_note is not None:
            review.ps_response = response_note
        review.save()
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    @action(
        detail=True,
        methods=['post'],
        url_path='send-message',
        parser_classes=[MultiPartParser, FormParser],
    )
    def send_message(self, request, pk=None):
        review = self.get_object()
        message_text = (
            request.data.get('message')
            or request.data.get('description')
            or ''
        ).strip()
        from_status = (request.data.get('from_status') or '').strip() or None
        to_status = (request.data.get('to_status') or '').strip() or None
        files = request.FILES.getlist('files')
        if not files:
            single_file = request.FILES.get('file') or request.FILES.get('image')
            if single_file:
                files = [single_file]

        message_obj = None
        if message_text or files:
            message_obj = ProductReviewMessage.objects.create(
                review=review,
                sender=request.user,
                from_status=from_status,
                to_status=to_status,
                message=message_text or '',
            )
            for file_obj in files:
                ProductReviewMessageAttachment.objects.create(
                    message=message_obj,
                    file=file_obj,
                )
            if review.product_id:
                ProductReviewReadState.objects.update_or_create(
                    user=request.user,
                    product_id=review.product_id,
                    defaults={'last_seen_message': message_obj},
                )
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    @action(detail=True, methods=['post'], url_path='mark-seen')
    def mark_seen(self, request, pk=None):
        review = self.get_object()
        if not review.product_id:
            return Response(self.get_serializer(review).data)
        latest_message = (
            ProductReviewMessage.objects.filter(review__product_id=review.product_id)
            .order_by('-created_at', '-id')
            .first()
        )
        if latest_message:
            ProductReviewReadState.objects.update_or_create(
                user=request.user,
                product_id=review.product_id,
                defaults={'last_seen_message': latest_message},
            )
            broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    # <-------- seccion 7: AV selecciona alternativa y reemplaza producto
    @action(
        detail=True,
        methods=['post'],
        url_path=r'select-alternative/(?P<alt_id>[^/.]+)',
    )
    def select_alternative(self, request, pk=None, alt_id=None):
        review = self.get_object()
        alternative = review.alternatives.filter(id=alt_id).first()
        if not alternative:
            return Response(
                {'error': 'Alternative not found for this review.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not review.product:
            return Response(
                {'error': 'Review has no linked product to replace.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            review.alternatives.update(is_selected=False)
            alternative.is_selected = True
            alternative.save(update_fields=['is_selected'])

            original = review.product
            replacement_name = (
                alternative.description.strip()
                if alternative.description
                else f"{original.name} (Alternative)"
            )
            replacement = ProductItem.objects.create(
                client=original.client,
                payer=original.payer,
                name=replacement_name,
                description=original.description,
                tags=original.tags,
                added_by=request.user,
                receipt=original.receipt,
                mission=original.mission,
                store=original.store,
                image=alternative.image,
                charged_price=original.charged_price,
                real_price=original.real_price,
                status='ANNOTATED',
                purchase_date=original.purchase_date,
            )
            review.product = replacement
            review.status = 'REPLACED'
            response_note = request.data.get('ps_response')
            if response_note is not None:
                review.ps_response = response_note
            review.save()
            original.delete()

        broadcast_update('products', action='updated')
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    # <-------- seccion 7: AV descarta el producto revisado
    @action(detail=True, methods=['post'], url_path='discard')
    def discard(self, request, pk=None):
        review = self.get_object()
        target_product = review.product
        review.status = 'DISCARDED'
        response_note = request.data.get('ps_response')
        if response_note is not None:
            review.ps_response = response_note
        review.save()
        if target_product:
            target_product.status = 'REJECTED'
            target_product.save(update_fields=['status'])
            broadcast_update('products', action='updated')
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)

    # <-------- seccion 7: AV conserva producto original
    @action(detail=True, methods=['post'], url_path='keep-original')
    def keep_original(self, request, pk=None):
        review = self.get_object()
        review.status = 'CONFIRMED'
        response_note = request.data.get('ps_response')
        if response_note is not None:
            review.ps_response = response_note
        review.save()
        if review.product:
            review.product.status = 'ANNOTATED'
            review.product.save(update_fields=['status'])
            broadcast_update('products', action='updated')
        broadcast_update('reviews', action='updated', object_id=review.id)
        return Response(self.get_serializer(review).data)


# <-------- seccion 7: CRUD de alternativas (soporte)
class ReviewAlternativeViewSet(viewsets.ModelViewSet):
    serializer_class = ReviewAlternativeSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        queryset = ReviewAlternative.objects.select_related(
            'review'
        ).all().order_by('-created_at')
        review_id = self.request.query_params.get('review')
        if review_id:
            queryset = queryset.filter(review_id=review_id)
        return queryset

    def perform_create(self, serializer):
        alternative = serializer.save()
        broadcast_update('reviews', action='updated', object_id=alternative.review_id)

    def perform_update(self, serializer):
        alternative = serializer.save()
        broadcast_update('reviews', action='updated', object_id=alternative.review_id)

    def perform_destroy(self, instance):
        review_id = instance.review_id
        super().perform_destroy(instance)
        broadcast_update('reviews', action='updated', object_id=review_id)

class ClientViewSet(viewsets.ModelViewSet):
    """
    Agente de Ventas (AV) crea los clientes aquí.
    Si eres AV: solo ves a los clientes que TÚ agregaste. (Requerimiento)
    """
    serializer_class = ClientSerializer
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.action == 'list':
            return ClientListSerializer
        if self.action == 'retrieve':
            return ClientDetailSerializer
        return ClientSerializer

    def get_queryset(self):
        prefetches = [
            Prefetch('products', queryset=get_product_nested_queryset()),
            Prefetch('payments', queryset=get_payment_queryset()),
        ]
        if self.action != 'list':
            prefetches.append(Prefetch('receipts', queryset=get_receipt_queryset()))
        queryset = Client.objects.prefetch_related(*prefetches).order_by('created_at', 'id')
        if self.action == 'list':
            queryset = filter_by_requested_ids(queryset, self.request)
        return queryset

    @action(detail=True, methods=['get'])
    def balance(self, request, pk=None):
        client = get_object_or_404(Client, pk=pk)
        self.check_object_permissions(request, client)
        return Response({'client': client.id, 'balance': calculate_client_share_balance_total(client)})

    def perform_create(self, serializer):
        # Asigna el Agente automáticamente y crea su enlace de historial activo de inmediato
        client = serializer.save(added_by=self.request.user)
        get_or_create_client_history_link(client, self.request.user)
        # <-------- seccion 8: notificar cambios de clientes
        broadcast_update('clients', action='created', object_id=client.id)

    def perform_update(self, serializer):
        client = serializer.save()
        status_value = (client.status or '').strip().lower()
        if status_value == 'active' and client.status != 'Active':
            client.status = 'Active'
            client.save(update_fields=['status'])
        broadcast_update('clients', action='updated', object_id=client.id)

    def perform_destroy(self, instance):
        client_id = instance.id
        super().perform_destroy(instance)
        broadcast_update('clients', action='deleted', object_id=client_id)

class ProductItemViewSet(viewsets.ModelViewSet):
    """
    Agente de Ventas (AV) anade los productos a la lista del cliente (status=ANNOTATED).
    Personal Shopper (PS) puede actualizar status=IN_REVIEW, precios y asignar un receipt.
    """
    queryset = ProductItem.objects.all()
    serializer_class = ProductItemSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_fields = ['client', 'status', 'receipt']

    def get_serializer_class(self):
        if self.action == 'list':
            return ProductItemNestedSerializer
        return ProductItemSerializer

    def get_queryset(self):
        queryset = get_product_nested_queryset() if self.action == 'list' else (
            super().get_queryset().select_related(
                'client', 'mission', 'store', 'payer', 'receipt', 'shipment'
            ).prefetch_related(
                Prefetch('shipments', queryset=get_shipment_summary_queryset()),
            )
        )
        client_id = self.request.query_params.get('client_id')
        receipt_id = self.request.query_params.get('receipt_id')
        if client_id:
            queryset = queryset.filter(client_id=client_id)
        if receipt_id:
            queryset = queryset.filter(receipt=receipt_id)
        return queryset

    def perform_create(self, serializer):
        mission = serializer.validated_data.get('mission')
        if mission is None:
            mission = Mission.objects.filter(
                status__in=['ACTIVE', 'PAUSED']
            ).order_by('-start_time').first()
        payer = serializer.validated_data.get('payer')
        store = serializer.validated_data.get('store')
        if mission is not None and mission.store_id:
            store = mission.store
        save_kwargs = {}
        if mission is not None:
            save_kwargs['mission'] = mission
        if payer is None and mission is not None and mission.payer_id:
            save_kwargs['payer'] = mission.payer
        if mission is not None or store is not None:
            save_kwargs['store'] = store
        product = serializer.save(**save_kwargs)
        if product.mission_id and product.client_id:
            product.mission.clients.add(product.client)
        # <-------- seccion 8: notificar cambios de productos
        broadcast_update('products', action='created', object_id=product.id)

    def perform_update(self, serializer):
        previous_client_id = serializer.instance.client_id
        previous_mission_id = serializer.instance.mission_id
        mission = serializer.validated_data.get('mission', serializer.instance.mission)
        store = serializer.validated_data.get('store', serializer.instance.store)
        if mission is not None and mission.store_id:
            store = mission.store
        product = serializer.save(mission=mission, store=store)
        if product.mission_id and product.client_id:
            product.mission.clients.add(product.client)
        deactivate_empty_client_share_links(previous_client_id, previous_mission_id)
        deactivate_empty_client_share_links(product.client_id, product.mission_id)
        broadcast_update('products', action='updated', object_id=product.id)

    def perform_destroy(self, instance):
        client_id = instance.client_id
        mission_id = instance.mission_id
        product_id = instance.id
        super().perform_destroy(instance)
        deactivate_empty_client_share_links(client_id, mission_id)
        broadcast_update('products', action='deleted', object_id=product_id, client_ids=[client_id], shopping_ids=[mission_id])


class StockCatalogProductViewSet(viewsets.ModelViewSet):
    queryset = StockCatalogProduct.objects.prefetch_related('orders').select_related('store', 'payer')
    serializer_class = StockCatalogProductSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    permission_classes = [IsAuthenticated]
    filterset_fields = ['is_active']

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action in {'retrieve', 'update', 'partial_update', 'destroy'}:
            return queryset
        show_inactive = str(self.request.query_params.get('include_inactive') or '').lower() in {'1', 'true', 'yes'}
        if not show_inactive:
            queryset = queryset.filter(is_active=True)
        return queryset

    def perform_create(self, serializer):
        product = serializer.save(created_by=self.request.user)
        broadcast_update('stock_catalog', action='created', object_id=product.id)

    def perform_update(self, serializer):
        product = serializer.save()
        broadcast_update('stock_catalog', action='updated', object_id=product.id)

    def perform_destroy(self, instance):
        product_id = instance.id
        super().perform_destroy(instance)
        broadcast_update('stock_catalog', action='deleted', object_id=product_id)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_stock_catalog_view(request):
    state = get_public_stock_catalog_state()
    if not state['enabled']:
        return Response({
            'enabled': False,
            'message': state['message'],
            'products': [],
        })
    products = StockCatalogProduct.objects.filter(
        is_active=True,
        stock_quantity__gt=F('sold_quantity'),
    ).order_by('-updated_at', '-id')
    serializer = PublicStockCatalogProductSerializer(products, many=True)
    return Response({'enabled': True, 'products': serializer.data})


@api_view(['GET', 'PATCH'])
@permission_classes([AllowAny])
def public_stock_catalog_status(request):
    if request.method == 'GET':
        return Response(get_public_stock_catalog_state())
    if not request.user.is_authenticated:
        return Response({'error': 'Authentication required.'}, status=status.HTTP_401_UNAUTHORIZED)
    raw_enabled = request.data.get('enabled')
    if isinstance(raw_enabled, str):
        enabled = raw_enabled.strip().lower() in {'1', 'true', 'yes', 'on'}
    else:
        enabled = bool(raw_enabled)
    return Response(set_public_stock_catalog_state(enabled))


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([PublicOrderThrottle])
def public_stock_catalog_order(request):
    state = get_public_stock_catalog_state()
    if not state['enabled']:
        return Response({'error': state['message']}, status=status.HTTP_403_FORBIDDEN)
    product_id = request.data.get('product')
    customer_name = str(request.data.get('customer_name') or '').strip()
    customer_phone = normalize_digits(request.data.get('customer_phone'))
    try:
        quantity = int(request.data.get('quantity') or 1)
    except (TypeError, ValueError):
        quantity = 1
    if not customer_name:
        return Response({'error': 'Captura tu nombre.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(customer_phone) < 10:
        return Response({'error': 'Captura un telefono valido.'}, status=status.HTTP_400_BAD_REQUEST)
    if quantity < 1:
        return Response({'error': 'Selecciona una cantidad valida.'}, status=status.HTTP_400_BAD_REQUEST)

    recipient = (
        User.objects.filter(username__iexact='clau').select_related('userprofile').first()
        or User.objects.filter(userprofile__display_name__iexact='clau').select_related('userprofile').first()
        or User.objects.filter(username__icontains='clau').select_related('userprofile').first()
        or User.objects.filter(userprofile__display_name__icontains='clau').select_related('userprofile').first()
    )
    sender_profile = None
    if recipient:
        try:
            candidate_profile = recipient.userprofile
        except Exception:
            candidate_profile = None
        if candidate_profile and candidate_profile.waha_api_url and candidate_profile.waha_session:
            sender_profile = candidate_profile
    if sender_profile is None:
        sender_profile = UserProfile.objects.filter(
            waha_api_url__gt='',
            waha_session__gt='',
        ).select_related('user').first()

    if not recipient or not sender_profile:
        return Response(
            {'error': 'No se encontro usuario Clau o configuracion WAHA.'},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    try:
        recipient_profile = recipient.userprofile
        phone = normalize_digits(recipient_profile.phone)
        country_code = normalize_digits(recipient_profile.phone_country_code or '52') or '52'
        suffix = str(sender_profile.waha_chat_id_suffix or '@c.us').strip() or '@c.us'
        chat_digits = phone if country_code and phone.startswith(country_code) else f'{country_code}{phone}'
        if not phone:
            raise ValueError('Clau no tiene telefono configurado.')
    except Exception as exc:
        return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    try:
        with transaction.atomic():
            product = get_object_or_404(
                StockCatalogProduct.objects.select_for_update(),
                id=product_id,
                is_active=True,
            )
            if product.available_quantity < quantity:
                return Response(
                    {'error': 'Ya no hay suficiente stock disponible para esa cantidad.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            message = (
                'Nueva solicitud del Catalogo de Stock\n\n'
                f'Cliente: {customer_name}\n'
                f'Telefono: {customer_phone}\n'
                f'Producto: {product.name}\n'
                f'Cantidad: {quantity}'
            )
            _send_waha_text_with_profile(sender_profile, f'{chat_digits}{suffix}', message)
            product.sold_quantity = int(product.sold_quantity or 0) + quantity
            product.save(update_fields=['sold_quantity', 'updated_at'])
            order = StockCatalogOrder.objects.create(
                product=product,
                customer_name=customer_name,
                customer_phone=customer_phone,
                quantity=quantity,
                status='WAHA_SENT',
                waha_detail='Mensaje enviado a Clau.',
            )
    except urllib_error.HTTPError as exc:
        response_text = exc.read().decode('utf-8', errors='replace')
        return Response(
            {'error': _format_waha_error_body(response_text, exc.code)},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except urllib_error.URLError as exc:
        return Response(
            {'error': f'No se pudo conectar con WAHA: {exc.reason}'},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except Exception as exc:
        return Response(
            {'error': f'No se pudo enviar el mensaje: {exc}'},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    broadcast_update('stock_catalog', action='ordered', object_id=product.id)
    return Response({
        'ok': True,
        'order_id': order.id,
        'waha_sent': True,
        'message': 'Solicitud enviada.',
    })

class ReceiptViewSet(viewsets.ModelViewSet):
    """
    Contenedor de todos los tickets subidos.
    """
    queryset = Receipt.objects.all()
    serializer_class = ReceiptSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_serializer_class(self):
        if self.action == 'list':
            return ReceiptListSerializer
        return ReceiptSerializer

    def get_queryset(self):
        return get_receipt_queryset()

    def perform_create(self, serializer):
        receipt = serializer.save()
        # <-------- seccion 8: notificar cambios de tickets
        broadcast_update('receipts', action='created', object_id=receipt.id)

    def perform_update(self, serializer):
        receipt = serializer.save()
        broadcast_update('receipts', action='updated', object_id=receipt.id)

    def perform_destroy(self, instance):
        receipt_id = instance.id
        client_id = instance.client_id
        super().perform_destroy(instance)
        broadcast_update('receipts', action='deleted', object_id=receipt_id, client_ids=[client_id], shopping_ids=[])

@api_view(['POST'])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def scan_receipt(request):
    """
    Simula escaneo de ticket por parte del Personal Shopper (PS).
    Extraerá algunos metadatos y creará un registro de tipo Receipt.
    """
    file_obj = request.data.get('receipt')
    
    # En desarrollo a veces podemos mandar strings si sólo queremos probar
    if not file_obj:
        return Response({"error": "No receipt image provided."}, status=status.HTTP_400_BAD_REQUEST)
    
    # Simulación de OCR - metadatos estandar
    real_price = round(random.uniform(10.0, 150.0), 2)
    markup = random.uniform(1.1, 1.2)
    charged_price = round(real_price * markup, 2)
    
    receipt = Receipt.objects.create(
        image=file_obj,
        total_real_price=real_price,
        total_charged_price=charged_price,
    )
    
    return Response({
        "message": "Ticket escaneado correctamente, ahora puedes vincular los items al ticket",
        "receipt_id": receipt.id,
        "scanned_data": {
            "total_real_price": real_price,
            "total_charged_price": charged_price,
            "tax_percentage": 8.00,
            "date": date.today().isoformat()
        }
    })


class ShoppingPaymentViewSet(viewsets.ModelViewSet):
    serializer_class = ShoppingPaymentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = get_payment_queryset()
        client_id = self.request.query_params.get('client')
        shopping_id = get_shopping_query_param(self.request)
        if client_id:
            queryset = queryset.filter(client_id=client_id)
        if shopping_id:
            queryset = queryset.filter(mission_id=shopping_id)
        return queryset

    def perform_create(self, serializer):
        payment = serializer.save(created_by=self.request.user)
        entry_kind = str(self.request.data.get('entry_kind') or 'SHOPPING').strip().upper()
        if entry_kind not in {'SHOPPING', 'CLIENT_BATCH'}:
            entry_kind = 'SHOPPING'
        group_token = self.request.data.get('entry_group_token')
        create_payment_entry(
            payment,
            payment.amount,
            payment.amount,
            self.request.user,
            entry_kind=entry_kind,
            group_token=group_token,
        )
        self._payment_response_instance = get_payment_for_response(payment)
        broadcast_update('payments', action='created', object_id=payment.id)
        broadcast_update('clients', action='updated', object_id=payment.client_id)

    def perform_update(self, serializer):
        previous_amount = Decimal(serializer.instance.amount or 0)
        payment = serializer.save()
        entry_kind = str(self.request.data.get('entry_kind') or 'SHOPPING').strip().upper()
        if entry_kind not in {'SHOPPING', 'CLIENT_BATCH'}:
            entry_kind = 'SHOPPING'
        group_token = self.request.data.get('entry_group_token')
        create_payment_entry(
            payment,
            Decimal(payment.amount or 0) - previous_amount,
            payment.amount,
            self.request.user,
            entry_kind=entry_kind,
            group_token=group_token,
        )
        self._payment_response_instance = get_payment_for_response(payment)
        broadcast_update('payments', action='updated', object_id=payment.id)
        broadcast_update('clients', action='updated', object_id=payment.client_id)

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        payment = getattr(self, '_payment_response_instance', None)
        if payment is not None:
            response.data = self.get_serializer(payment).data
        return response

    def update(self, request, *args, **kwargs):
        response = super().update(request, *args, **kwargs)
        payment = getattr(self, '_payment_response_instance', None)
        if payment is not None:
            response.data = self.get_serializer(payment).data
        return response

    def perform_destroy(self, instance):
        payment_id = instance.id
        client_id = instance.client_id
        mission_id = instance.mission_id
        super().perform_destroy(instance)
        broadcast_update('payments', action='deleted', object_id=payment_id, client_ids=[client_id], shopping_ids=[mission_id])
        broadcast_update('clients', action='updated', object_id=client_id)

    @action(
        detail=True,
        methods=['patch', 'delete'],
        url_path=r'entries/(?P<entry_id>[^/.]+)',
    )
    def manage_entry(self, request, pk=None, entry_id=None):
        payment = self.get_object()
        entry = payment.entries.filter(id=entry_id).first()
        if not entry:
            return Response(
                {'error': 'Payment entry not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if request.method.lower() == 'patch':
            raw_amount = request.data.get('amount')
            try:
                amount = Decimal(str(raw_amount))
            except Exception:
                return Response(
                    {'error': 'A valid amount is required.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            entry.amount = amount
            entry.save(update_fields=['amount'])
        else:
            entry.delete()
        payment = recalculate_payment_entry_totals(payment)
        payment = get_payment_for_response(payment)
        broadcast_update('payments', action='updated', object_id=payment.id)
        broadcast_update('clients', action='updated', object_id=payment.client_id)
        return Response(self.get_serializer(payment).data)


class ShipmentPagination(PageNumberPagination):
    page_size = 20


class ShipmentViewSet(viewsets.ModelViewSet):
    serializer_class = InternalShipmentSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_serializer_class(self):
        if self.action == 'list':
            return ShipmentListSerializer
        return InternalShipmentSerializer

    def get_queryset(self):
        if self.action == 'list':
            sort = self.request.query_params.get('sort', 'NUMBER').upper()
            ordering = (
                ['-updated_at', '-id'] if sort == 'UPDATED' else ['-id']
            )
            client_shipment_number = (
                Shipment.objects.filter(client_id=OuterRef('client_id'))
                .filter(
                    Q(created_at__lt=OuterRef('created_at'))
                    | Q(created_at=OuterRef('created_at'), id__lte=OuterRef('id'))
                )
                .order_by()
                .values('client_id')
                .annotate(total=Count('id'))
                .values('total')[:1]
            )
            queryset = (
                Shipment.objects.select_related(
                    'client', 'product', 'mission', 'created_by'
                )
                .annotate(
                    product_count=Count('products', distinct=True),
                    evidence_count=Count('evidence', distinct=True),
                    client_shipment_number=Subquery(
                        client_shipment_number,
                        output_field=IntegerField(),
                    ),
                )
                .all()
                .order_by(
                    Case(
                        When(status=Shipment.Status.PENDING, then=Value(0)),
                        default=Value(1),
                        output_field=IntegerField(),
                    ),
                    *ordering,
                )
            )
        else:
            queryset = get_shipment_detail_queryset()
        client_id = self.request.query_params.get('client')
        mission_id = get_shopping_query_param(self.request)
        product_id = self.request.query_params.get('product')
        if client_id:
            queryset = queryset.filter(client_id=client_id)
        if mission_id:
            queryset = queryset.filter(mission_id=mission_id)
        if product_id:
            queryset = queryset.filter(products__id=product_id)
        status_filter = self.request.query_params.get('status', '').upper()
        if status_filter in {'PENDING', 'SHIPPED', 'DELIVERED', 'CANCELLED'}:
            queryset = queryset.filter(status=status_filter)
        search = self.request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(client__name__icontains=search)
                | Q(carrier__icontains=search)
                | Q(tracking_number__icontains=search)
                | Q(second_package__tracking_number__icontains=search)
                | Q(mission__name__icontains=search)
                | Q(products__name__icontains=search)
            ).distinct()
        return queryset

    def list(self, request, *args, **kwargs):
        if 'page' not in request.query_params:
            return super().list(request, *args, **kwargs)
        paginator = ShipmentPagination()
        page = paginator.paginate_queryset(self.filter_queryset(self.get_queryset()), request)
        serializer = self.get_serializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def perform_create(self, serializer):
        client = serializer.validated_data.get('client')
        if not client:
            raise serializers.ValidationError({'detail': 'Client is required.'})
        products = serializer.validated_data.pop('products', None)
        if products is not None:
            if any(product.client_id != client.id for product in products):
                raise serializers.ValidationError({'products': 'All products must belong to the client.'})
            validate_products_ready_for_shipment(products)
            validate_products_not_assigned_to_other_shipments(products)
        with transaction.atomic():
            shipment = serializer.save(created_by=self.request.user, product=None)
            if products is not None:
                attach_products_to_shipment(shipment, products)
        client_updated = sync_shipment_shipping_address(
            shipment,
            serializer.validated_data,
        )
        touch_shipping_carrier_recommendation(
            self.request.user,
            shipment.carrier,
        )
        broadcast_update('shipments', action='created', object_id=shipment.id)
        if client_updated:
            broadcast_update('clients', action='updated', object_id=client.id)

    def perform_update(self, serializer):
        client = serializer.validated_data.get('client', serializer.instance.client)
        if not client:
            raise serializers.ValidationError({'detail': 'Client is required.'})
        products = serializer.validated_data.pop('products', None)
        if products is not None:
            if any(product.client_id != client.id for product in products):
                raise serializers.ValidationError({'products': 'All products must belong to the client.'})
            validate_products_ready_for_shipment(products)
            validate_products_not_assigned_to_other_shipments(products, shipment=serializer.instance)
        with transaction.atomic():
            shipment = serializer.save(product=serializer.instance.product)
            if products is not None:
                attach_products_to_shipment(shipment, products)
        client_updated = sync_shipment_shipping_address(
            shipment,
            serializer.validated_data,
        )
        touch_shipping_carrier_recommendation(
            self.request.user,
            shipment.carrier,
        )
        broadcast_update('shipments', action='updated', object_id=shipment.id)
        if client_updated:
            broadcast_update('clients', action='updated', object_id=client.id)

    def perform_destroy(self, instance):
        if instance.status != Shipment.Status.PENDING:
            raise serializers.ValidationError(
                {'detail': 'Solo se pueden eliminar envios en estado Pendiente.'}
            )
        shipment_id = instance.id
        shipment_products = list(instance.products.all())
        product_ids = [product.id for product in shipment_products]
        evidence_files = list(
            instance.evidence.exclude(file='').values_list('file', flat=True)
        )
        ShipmentShareLink.objects.filter(shipment=instance).update(is_active=False)
        super().perform_destroy(instance)
        for evidence_file in evidence_files:
            try:
                default_storage = ShipmentEvidence._meta.get_field('file').storage
                default_storage.delete(evidence_file)
            except Exception:
                pass
        for product in shipment_products:
            sync_detached_product_status(product)
        for product_id in product_ids:
            broadcast_update('products', action='updated', object_id=product_id)
        broadcast_update('shipments', action='deleted', object_id=shipment_id)

    @action(detail=True, methods=['post'], url_path='assign-product')
    def assign_product(self, request, pk=None):
        shipment = self.get_object()
        product_id = request.data.get('product')
        product = ProductItem.objects.filter(id=product_id).first()
        if not product:
            return Response({'error': 'Product not found.'}, status=status.HTTP_404_NOT_FOUND)
        if product.client_id != shipment.client_id:
            return Response({'error': 'Product belongs to a different client.'}, status=status.HTTP_400_BAD_REQUEST)
        current_products = list(shipment.products.all())
        if product.id not in [item.id for item in current_products]:
            current_products.append(product)
        attach_products_to_shipment(shipment, current_products)
        broadcast_update('shipments', action='updated', object_id=shipment.id)
        return Response(self.get_serializer(shipment).data)

    @action(detail=True, methods=['post'], url_path='set-products')
    def set_products(self, request, pk=None):
        shipment = self.get_object()
        product_ids = request.data.get('products') or []
        if not isinstance(product_ids, list):
            return Response(
                {'error': 'Products must be provided as a list.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cleaned_ids = []
        for product_id in product_ids:
            try:
                product_id = int(product_id)
                if product_id not in cleaned_ids:
                    cleaned_ids.append(product_id)
            except (TypeError, ValueError):
                continue
        products = list(
            ProductItem.objects.filter(id__in=cleaned_ids).select_related('mission', 'client')
        )
        product_map = {product.id: product for product in products}
        products = [product_map[product_id] for product_id in cleaned_ids if product_id in product_map]
        found_ids = set(product_map.keys())
        missing_ids = [product_id for product_id in cleaned_ids if product_id not in found_ids]
        if missing_ids:
            return Response(
                {'error': 'One or more products were not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if any(product.client_id != shipment.client_id for product in products):
            return Response(
                {'error': 'All products must belong to the same client as the shipment.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        attach_products_to_shipment(shipment, products)
        broadcast_update('shipments', action='updated', object_id=shipment.id)
        return Response(self.get_serializer(shipment).data)

    @action(detail=True, methods=['post'], url_path='upload-evidence')
    def upload_evidence(self, request, pk=None):
        shipment = self.get_object()
        uploaded_files = request.FILES.getlist('files')
        if not uploaded_files:
            single_file = request.FILES.get('file')
            if single_file:
                uploaded_files = [single_file]
        if not uploaded_files:
            return Response(
                {'error': 'At least one file is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate the whole batch before saving any evidence or payment date.
        validated_files = []
        for uploaded_file in uploaded_files:
            content_type = str(getattr(uploaded_file, 'content_type', '') or '').lower()
            if content_type.startswith('image/'):
                media_type = ShipmentEvidence.MediaType.IMAGE
            elif content_type.startswith('video/'):
                media_type = ShipmentEvidence.MediaType.VIDEO
            else:
                return Response(
                    {'error': 'Only image or video files are allowed.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            validated_files.append((uploaded_file, media_type))
        created_items = []
        with transaction.atomic():
            shipment = Shipment.objects.select_for_update().get(pk=shipment.pk)
            first_evidence = not shipment.evidence.exists()
            for uploaded_file, media_type in validated_files:
                created_items.append(
                    ShipmentEvidence.objects.create(
                        shipment=shipment,
                        uploaded_by=request.user,
                        file=uploaded_file,
                        media_type=media_type,
                    )
                )
            if first_evidence and shipment.payment_date is None:
                payment_date = timezone.localdate(
                    created_items[0].created_at, timezone=ZoneInfo(get_system_time_zone())
                )
                Shipment.objects.filter(pk=shipment.pk, payment_date__isnull=True).update(
                    payment_date=payment_date
                )
        shipment = get_shipment_detail_queryset().get(id=shipment.id)
        broadcast_update('shipments', action='updated', object_id=shipment.id)
        return Response(
            {
                'shipment': self.get_serializer(shipment).data,
                'evidence': ShipmentEvidenceSerializer(
                    created_items,
                    many=True,
                    context={'request': request},
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['post'], url_path=r'evidence/(?P<evidence_id>[^/.]+)/replace')
    def replace_evidence(self, request, pk=None, evidence_id=None):
        shipment = self.get_object()
        evidence = shipment.evidence.filter(id=evidence_id).first()
        if not evidence:
            return Response(
                {'error': 'Evidence not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        uploaded_file = request.FILES.get('file')
        if uploaded_file is None:
            uploaded_files = request.FILES.getlist('files')
            uploaded_file = uploaded_files[0] if uploaded_files else None
        if uploaded_file is None:
            return Response(
                {'error': 'A file is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        content_type = str(getattr(uploaded_file, 'content_type', '') or '').lower()
        if content_type.startswith('image/'):
            media_type = ShipmentEvidence.MediaType.IMAGE
        elif content_type.startswith('video/'):
            media_type = ShipmentEvidence.MediaType.VIDEO
        else:
            return Response(
                {'error': 'Only image or video files are allowed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        previous_file = evidence.file.name
        evidence.file = uploaded_file
        evidence.media_type = media_type
        evidence.uploaded_by = request.user
        evidence.save(update_fields=['file', 'media_type', 'uploaded_by'])
        if previous_file and previous_file != evidence.file.name:
            try:
                ShipmentEvidence._meta.get_field('file').storage.delete(previous_file)
            except Exception:
                pass
        shipment = get_shipment_detail_queryset().get(id=shipment.id)
        broadcast_update('shipments', action='updated', object_id=shipment.id)
        return Response(
            {
                'shipment': self.get_serializer(shipment).data,
                'evidence': ShipmentEvidenceSerializer(
                    evidence,
                    context={'request': request},
                ).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=['delete'], url_path=r'evidence/(?P<evidence_id>[^/.]+)')
    def delete_evidence(self, request, pk=None, evidence_id=None):
        shipment = self.get_object()
        evidence = shipment.evidence.filter(id=evidence_id).first()
        if not evidence:
            return Response(
                {'error': 'Evidence not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        evidence_file = evidence.file.name
        evidence.delete()
        if evidence_file:
            try:
                ShipmentEvidence._meta.get_field('file').storage.delete(evidence_file)
            except Exception:
                pass
        shipment = get_shipment_detail_queryset().get(id=shipment.id)
        broadcast_update('shipments', action='updated', object_id=shipment.id)
        return Response(self.get_serializer(shipment).data)


class ExpenseViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseSerializer
    permission_classes = [IsAuthenticated]

    def _is_both_user(self):
        profile = getattr(self.request.user, 'userprofile', None)
        return str(getattr(profile, 'role', '') or '').upper() == 'BOTH'

    def get_queryset(self):
        queryset = Expense.objects.select_related('created_by').all().order_by('-expense_date', '-id')
        if not self._is_both_user():
            return queryset.none()
        start_date = self.request.query_params.get('start')
        end_date = self.request.query_params.get('end')
        if start_date:
            queryset = queryset.filter(expense_date__gte=start_date)
        if end_date:
            queryset = queryset.filter(expense_date__lte=end_date)
        return queryset

    def perform_create(self, serializer):
        if not self._is_both_user():
            raise serializers.ValidationError({'detail': 'Only BOTH users can create expenses.'})
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        if not self._is_both_user():
            raise serializers.ValidationError({'detail': 'Only BOTH users can update expenses.'})
        serializer.save()
