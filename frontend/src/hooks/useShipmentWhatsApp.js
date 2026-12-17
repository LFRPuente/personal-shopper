import { V, getClientWahaChatId } from '../utils.js';
import { getPendingShipmentAge } from '../pendingShipmentAge.js';
import { getApiErrorMessage } from './useApiClient.js';

function greeting(clientName) {
  const name = String(clientName || '')
    .replace(/\d+/g, '')
    .replace(/^[\s#.:_\-–—()]+|[\s#.:_\-–—()]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name ? `¡Hola, ${name}! ✨` : '¡Hola! ✨';
}

export function buildShipmentClosingMessage(clientName, shareUrl) {
  return [
    greeting(clientName),
    '📦 Ya estamos preparando el cierre de tu cajita. ¿Nos confirmas que todo está correcto?',
    `🔗 *Revisa los productos de tu envío aquí:*\n${shareUrl}`,
    '¡Gracias! 💛',
  ].join('\n\n');
}

export function buildWarehouseReminder(clientName, { items }, shareUrl) {
  const overdue = items.filter(({ days }) => days > 45);
  const selected = overdue.length ? overdue : items;
  const oldest = selected[0].days;
  const youngest = selected[selected.length - 1].days;
  const duration = youngest === oldest ? `*${oldest} días*` : `entre *${youngest} y ${oldest} días*`;
  const pending = selected.length === 1
    ? '*1 producto* pendiente de envío que lleva'
    : `*${selected.length} productos* pendientes de envío que llevan`;
  const policy = overdue.length
    ? 'Recuerda que, por el espacio disponible y el volumen de mercancía que manejamos, nuestras políticas establecen *30 días* de resguardo sin costo. Pasado ese plazo, los productos pueden descartarse por falta de espacio y ya no nos es posible hacernos responsables.'
    : 'Recuerda que, por políticas de espacio y el alto volumen de mercancía que manejamos, el resguardo sin costo es de *30 días*. Pasado ese tiempo, los productos pueden descartarse por capacidad y ya no nos es posible hacernos responsables.';
  const availability = selected.length === 1 ? 'que ya no esté disponible' : 'que ya no estén disponibles';
  const status = overdue.length
    ? `Cada client@ debe solicitar su envío dentro del plazo. Es posible ${availability}, pero con gusto podemos revisar su estatus por ti.`
    : 'Solicitar la programación de envío a tiempo corresponde a cada client@, pero con mucho gusto revisamos su estatus por ti.';

  return [
    `📦 ${greeting(clientName)} Te escribimos para avisarte sobre tus productos en bodega.`,
    policy,
    `Vimos que tienes ${pending} ${duration} en bodega. ${status}`,
    overdue.length
      ? 'Si deseas agendar tu envío, escríbenos por aquí y con gusto te ayudamos 💛'
      : 'Si deseas agendar tu envío, escríbenos por aquí y te apoyamos encantados 💛',
    `🔗 *Puedes revisar tus productos en tu historial:*\n${shareUrl}`,
  ].join('\n\n');
}

const SENT_SHIPMENTS_KEY = 'shipment_whatsapp_sent_ids';

export function isShipmentWhatsAppSent(shipment, sentShipmentWhatsAppIds) {
  if (!shipment) return false;
  if (shipment.whatsapp_sent_at) return true;
  const id = Number(shipment.id);
  return Number.isFinite(id) && typeof sentShipmentWhatsAppIds?.has === 'function' && sentShipmentWhatsAppIds.has(id);
}

function readSentShipments() {
  try {
    const ids = JSON.parse(localStorage.getItem(SENT_SHIPMENTS_KEY) || '[]');
    return new Set(Array.isArray(ids) ? ids : []);
  } catch {
    return new Set();
  }
}

export function useShipmentWhatsApp({ user, setClients, setShipments, apiFetch, generateClientHistoryShareLink, openInputDialog, notifyInfo, notifyError, notifySuccess }) {
  const [activeMessage, setActiveMessage] = V.useState(null);
  const [sentShipmentWhatsAppIds, setSentShipmentWhatsAppIds] = V.useState(readSentShipments);
  const busyRef = V.useRef(false);

  V.useEffect(() => {
    const syncSentShipments = (event) => {
      if (event.key === SENT_SHIPMENTS_KEY || event.key === null) {
        setSentShipmentWhatsAppIds(readSentShipments());
      }
    };
    window.addEventListener('storage', syncSentShipments);
    return () => window.removeEventListener('storage', syncSentShipments);
  }, []);

  const compose = V.useCallback(async ({ client, shipment }) => {
    if (busyRef.current) return;
    const profile = user?.profile || {};
    if (!String(profile.waha_api_url || '').trim() || !String(profile.waha_session || '').trim()) {
      notifyInfo('Configura la URL de WAHA y la sesión en Perfil.');
      return;
    }

    busyRef.current = true;
    setActiveMessage(shipment ? { shipmentId: shipment.id } : { clientId: client.id });
    try {
      const recipient = client || await apiFetch(`/clients/${shipment.client}/`);
      const chatId = getClientWahaChatId(recipient, profile);
      if (!chatId) {
        notifyError('El cliente no tiene teléfono configurado.');
        return;
      }
      const aged = shipment ? null : getPendingShipmentAge(recipient);
      if (aged && !aged.count) {
        notifyInfo('El cliente ya no tiene productos de más de 30 días pendientes de envío.');
        return;
      }

      const result = await generateClientHistoryShareLink(
        recipient,
        shipment ? { focusShipmentId: shipment.id } : {},
      );
      let shareUrl = String(result.share_url || '').trim();
      if (shipment && shareUrl.includes('/share/client/') && !shareUrl.includes('focus_shipment_id=')) {
        const url = new URL(shareUrl, window.location.origin);
        url.searchParams.set('focus_shipment_id', String(shipment.id));
        shareUrl = url.toString();
      }
      const text = shipment
        ? buildShipmentClosingMessage(recipient.name, shareUrl)
        : buildWarehouseReminder(recipient.name, aged, shareUrl);

      const draft = await openInputDialog({
        title: shipment ? 'Cierre de cajita por WhatsApp' : 'Recordatorio de bodega por WhatsApp',
        message: `Para: ${recipient.name} · ${chatId.split('@')[0]}`,
        confirmLabel: 'Enviar por WhatsApp',
        fields: [{ name: 'text', type: 'whatsapp', label: 'Mensaje', value: text, required: true, rows: 10 }],
      });
      if (!draft) return;
      const sent = await apiFetch('/whatsapp/send-text/', {
        method: 'POST',
        body: JSON.stringify({
          chat_id: chatId,
          text: draft.text.trim(),
          ...(shipment ? { shipment_id: shipment.id } : {}),
          ...(client ? { warehouse_client_id: recipient.id } : {}),
        }),
      });
      if (sent?.ok !== true) {
        throw new Error('WAHA no confirmó el envío del mensaje.');
      }
      if (shipment) {
        const nextIds = readSentShipments();
        for (const id of sentShipmentWhatsAppIds) nextIds.add(id);
        nextIds.add(Number(shipment.id));
        try {
          localStorage.setItem(SENT_SHIPMENTS_KEY, JSON.stringify([...nextIds]));
        } catch {
          // Keep the indicator for the current session if storage is unavailable.
        }
        setSentShipmentWhatsAppIds(nextIds);
        if (typeof setShipments === 'function') {
          const whatsappSentAt = sent.whatsapp_sent_at || new Date().toISOString();
          setShipments((items) => (Array.isArray(items) ? items : []).map((item) => (
            Number(item && item.id) === Number(shipment.id)
              ? { ...item, whatsapp_sent_at: whatsappSentAt }
              : item
          )));
        }
      }
      if (client) {
        setClients((clients) => clients.map((item) => item.id === client.id
          ? { ...item, warehouse_reminder_status: sent.warehouse_reminder_status }
          : item));
      }
      notifySuccess('Mensaje enviado por WhatsApp.');
    } catch (error) {
      console.error('Failed sending WhatsApp message', error);
      notifyError(getApiErrorMessage(error, 'No se pudo enviar el mensaje por WhatsApp.'));
    } finally {
      busyRef.current = false;
      setActiveMessage(null);
    }
  }, [user, setClients, setShipments, apiFetch, generateClientHistoryShareLink, openInputDialog, notifyInfo, notifyError, notifySuccess, sentShipmentWhatsAppIds]);

  const sendShipmentWhatsApp = V.useCallback((shipment) => {
    if (shipment?.id && shipment.client) return compose({ shipment });
  }, [compose]);
  const sendWarehouseReminder = V.useCallback((client) => {
    if (client?.id) return compose({ client });
  }, [compose]);

  return {
    sendShipmentWhatsApp,
    sentShipmentWhatsAppIds,
    sendingShipmentWhatsAppId: activeMessage?.shipmentId ?? null,
    sendWarehouseReminder,
    sendingWarehouseReminderId: activeMessage?.clientId ?? null,
  };
}
