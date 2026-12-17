import ShipmentInternalComment from '../components/ShipmentInternalComment.jsx';
import { buildShipmentProductGallery, formatShipmentProductDate } from '../shipmentGallery.js';
import {
  V,
  c,
  SHIPMENT_CARRIER_OPTIONS,
  canEditShipmentBox,
  DARK_NATIVE_SELECT_STYLE,
  NATIVE_DROPDOWN_OPTION_STYLE,
  getShipmentStatusLabel,
  getShipmentTrackingUrl,
  resolveMediaUrl, resolveThumbUrl, fallbackToOriginalImage
} from '../utils.js';
import { useShipmentsContext } from '../AppContext.jsx';
import ShipmentPaymentDate from '../components/ShipmentPaymentDate.jsx';
import { isShipmentWhatsAppSent } from '../hooks/useShipmentWhatsApp.js';
import { createShipmentPackage, SHIPMENT_PACKAGE_FIELDS } from '../shipmentPackages.js';

export const SHIPMENTS_SECTION_REQUIRED_CONTEXT = [
  'shipments',
  'shipmentSearch',
  'setShipmentSearch',
  'shipmentSort',
  'setShipmentSort',
  'shipmentTotalCount',
  'shipmentHasNextPage',
  'shipmentLoading',
  'loadMoreShipments',
  'isDesktopLayout',
  'openShipmentEditor',
  'isShipmentExpanded',
  'shipmentHasHydratedDetail',
  'shipmentDetailLoadingIds',
  'shipmentForm',
  'getShipmentFormState',
  'shipmentSelectedProducts',
  'toggleExpandedShipment',
  'openShipmentEvidencePicker',
  'shipmentEvidenceUploadingId',
  'copyClientShipmentHistoryLink',
  'sendShipmentWhatsApp',
  'sentShipmentWhatsAppIds',
  'sendingShipmentWhatsAppId',
  'copiedClientShareLinks',
  'deleteShipment',
  'formatAmount',
  'getShipmentSalePriceAmount',
  'updateShipmentForm',
  'resetExpandedShipmentForm',
  'shipmentSaving',
  'saveShipmentEditor',
  'saveShipmentPaymentDate',
  'getClientShipmentAddressOptions',
  'toggleShipmentProductSelection',
  'openShipmentEvidenceMenuId',
  'setOpenShipmentEvidenceMenuId',
  'getShipmentEvidenceKind',
  'openShipmentEvidenceReplacePicker',
  'shipmentEvidenceReplacingId',
  'deleteShipmentEvidence',
  'shipmentEvidenceDeletingId',
  'setFullscreenImage',
  'openProductStatusId',
  'setOpenProductStatusId',
  'setOpenProductMenuId',
  'setOpenProductInfoId',
  'setShipmentProductPickerOpen',
  'getProductStatusChipClassName',
  'getProductStatusLabel',
  'productStatusUpdatingId',
  'setShipmentProductStatusQuick',
  'getProductPaymentAmount',
  'clientBalances',
  'clientBalanceLoadingIds',
  'clientBalanceErrors',
];

const DEFAULT_CONTEXT = {
  shipments: [],
  shipmentSearch: '',
  setShipmentSearch: () => {},
  shipmentSort: 'NUMBER',
  setShipmentSort: () => {},
  shipmentTotalCount: 0,
  shipmentHasNextPage: false,
  shipmentLoading: false,
  loadMoreShipments: () => {},
  isDesktopLayout: false,
  openShipmentEditor: () => {},
  isShipmentExpanded: () => false,
  shipmentHasHydratedDetail: () => false,
  shipmentDetailLoadingIds: [],
  shipmentForm: { id: null, carrier: '', status: 'PENDING', tracking_number: '', guide_price: '', client_price: '', includes_insurance: false, insurance_price: '', insurance_sale_price: '', package_length: '', package_width: '', package_height: '', package_weight: '', shipping_address: '', product_ids: [] },
  getShipmentFormState: () => null,
  shipmentSelectedProducts: [],
  toggleExpandedShipment: () => {},
  openShipmentEvidencePicker: () => {},
  shipmentEvidenceUploadingId: null,
  copyClientShipmentHistoryLink: () => {},
  sendShipmentWhatsApp: () => {},
  sentShipmentWhatsAppIds: new Set(),
  sendingShipmentWhatsAppId: null,
  copiedClientShareLinks: [],
  deleteShipment: () => {},
  formatAmount: (value) => String(value ?? ''),
  getShipmentSalePriceAmount: () => 0,
  updateShipmentForm: () => {},
  resetExpandedShipmentForm: () => {},
  shipmentSaving: false,
  saveShipmentEditor: () => {},
  saveShipmentPaymentDate: () => {},
  getClientShipmentAddressOptions: () => [],
  toggleShipmentProductSelection: () => {},
  openShipmentEvidenceMenuId: null,
  setOpenShipmentEvidenceMenuId: () => {},
  getShipmentEvidenceKind: () => 'IMAGE',
  openShipmentEvidenceReplacePicker: () => {},
  shipmentEvidenceReplacingId: null,
  deleteShipmentEvidence: () => {},
  shipmentEvidenceDeletingId: null,
  setFullscreenImage: () => {},
  openProductStatusId: null,
  setOpenProductStatusId: () => {},
  setOpenProductMenuId: () => {},
  setOpenProductInfoId: () => {},
  setShipmentProductPickerOpen: () => {},
  getProductStatusChipClassName: () => '',
  getProductStatusLabel: (value) => String(value || ''),
  productStatusUpdatingId: null,
  setShipmentProductStatusQuick: () => {},
  getProductPaymentAmount: () => Number.NaN,
  clientBalances: {},
  clientBalanceLoadingIds: [],
  clientBalanceErrors: {},
};

const SHIPMENT_PRODUCT_PREVIEW_LIMIT = 6;

const SHIPMENT_EVIDENCE_PREVIEW_LIMIT = 6;

function ShipmentProductsGrid({
  shipment,
  canEditBox,
  selectedProducts,
  formatAmount,
  resolveMediaUrl: resolveMedia = resolveMediaUrl,
  getProductPaymentAmount,
  openProductStatusId,
  setOpenProductStatusId,
  setOpenProductMenuId,
  setOpenProductInfoId,
  setShipmentProductPickerOpen,
  getProductStatusChipClassName,
  getProductStatusLabel,
  productStatusUpdatingId,
  setShipmentProductStatusQuick,
  setFullscreenImage,
  toggleShipmentProductSelection,
}) {
  const [visibleLimit, setVisibleLimit] = V.useState(SHIPMENT_PRODUCT_PREVIEW_LIMIT);
  const productsSaleTotal = selectedProducts.reduce((total, product) => total + getProductPaymentAmount(product), 0);
  V.useEffect(() => {
    setVisibleLimit(SHIPMENT_PRODUCT_PREVIEW_LIMIT);
  }, [shipment && shipment.id, selectedProducts.length]);
  const visibleProducts = selectedProducts.slice(0, visibleLimit);
  const hasMoreProducts = selectedProducts.length > visibleProducts.length;

  return c.jsxs('div', {
    className: 'rounded-lg bg-sky-50 dark:bg-sky-950/20 px-2.5 py-2',
    children: [
      c.jsxs('div', {
        className: 'flex items-center justify-between gap-2',
        children: [
          c.jsxs('p', {
            className:
              'text-[10px] uppercase font-bold text-sky-700 dark:text-sky-300',
            children: ['Productos (', selectedProducts.length || 0, ') · Total de venta: $', formatAmount(productsSaleTotal)],
          }),
          canEditBox &&
            c.jsxs('button', {
              type: 'button',
              onClick: () => setShipmentProductPickerOpen(true),
              className:
                'inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 dark:text-sky-300',
              children: [
                c.jsx('span', {
                  className: 'material-symbols-outlined text-[13px]',
                  children: 'photo_library',
                }),
                'Galeria',
              ],
            }),
        ],
      }),
      selectedProducts.length > 0
        ? c.jsx('div', {
            className: 'mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2',
            children: visibleProducts.map((product) => {
              const productPrice = getProductPaymentAmount(product);
              const productStatusValue = String(
                (product && product.status) || 'ANNOTATED',
              ).toUpperCase();
              const shipmentDisplayStatusValue =
                productStatusValue === 'BOUGHT' ? 'ANNOTATED' : productStatusValue;
              const shipmentProductStatusActions = [
                { value: 'ANNOTATED', label: 'Anotado', icon: 'edit_note' },
                { value: 'SHIPPED', label: 'Enviado', icon: 'local_shipping' },
              ];

              return c.jsx(
                'div',
                {
                  className:
                    'relative overflow-visible rounded-xl border border-sky-100 dark:border-sky-900 bg-white/90 dark:bg-slate-900/80 ui-media-card',
                  children: c.jsxs('div', {
                    className: 'relative text-left w-full',
                    children: [
                      c.jsxs('div', {
                        className: `absolute top-2 left-2 ${openProductStatusId === product.id ? 'z-50' : 'z-20'}`,
                        'data-product-status': '1',
                        children: [
                          c.jsx('button', {
                            type: 'button',
                            onClick: (event) => {
                              event.stopPropagation();
                              setOpenProductMenuId(null);
                              setOpenProductInfoId(null);
                              setOpenProductStatusId((currentId) =>
                                currentId === product.id ? null : product.id,
                              );
                            },
                            className: `w-6 h-6 rounded-full border shadow-sm backdrop-blur-[2px] flex items-center justify-center ${getProductStatusChipClassName(shipmentDisplayStatusValue)} ${productStatusUpdatingId === product.id ? 'opacity-70 cursor-wait' : ''}`,
                            title: `Cambiar status (${getProductStatusLabel(shipmentDisplayStatusValue)})`,
                            children: c.jsx('span', {
                              className: `material-symbols-outlined text-[12px] ${productStatusUpdatingId === product.id ? 'animate-spin' : ''}`,
                              children:
                                productStatusUpdatingId === product.id
                                  ? 'progress_activity'
                                  : shipmentDisplayStatusValue === 'SHIPPED'
                                    ? 'local_shipping'
                                    : 'edit_note',
                            }),
                          }),
                          openProductStatusId === product.id &&
                            c.jsxs('div', {
                              className:
                                'absolute left-0 top-8 z-40 min-w-[118px] rounded-xl border border-slate-200/90 bg-white/96 p-1 shadow-xl backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/96',
                              children: [
                                c.jsx('div', {
                                  className:
                                    'px-2 pb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400',
                                  children: 'Cambiar status',
                                }),
                                shipmentProductStatusActions.map((action) =>
                                  c.jsxs(
                                    'button',
                                    {
                                      type: 'button',
                                      onClick: (event) => {
                                        event.stopPropagation();
                                        setOpenProductStatusId(null);
                                        setShipmentProductStatusQuick(
                                          product.id,
                                          action.value,
                                        );
                                      },
                                      disabled:
                                        productStatusUpdatingId === product.id,
                                      className:
                                        'w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80 disabled:opacity-60 disabled:cursor-wait',
                                      children: [
                                        c.jsx('span', { children: action.label }),
                                        c.jsx('span', {
                                          className:
                                            'material-symbols-outlined text-[13px]',
                                          children: action.icon,
                                        }),
                                      ],
                                    },
                                    `shipment-status-${product.id}-${action.value}`,
                                  ),
                                ),
                              ],
                            }),
                        ],
                      }),
                      product.image
                        ? c.jsx('img', {
                            src: resolveThumbUrl(product.image),
                            "data-original": resolveMediaUrl(product.image),
                            onError: fallbackToOriginalImage,
                            loading: 'lazy',
                            decoding: 'async',
                            className:
                              'w-full aspect-[4/5] object-cover cursor-zoom-in rounded-t-xl',
                            onClick: (event) => {
                              event.stopPropagation();
                              const gallery = buildShipmentProductGallery(selectedProducts, {
                                resolveMedia,
                                getProductPaymentAmount,
                                formatAmount,
                              });
                              const index = Math.max(0, gallery.findIndex((entry) => entry.productId === product.id));
                              setFullscreenImage({
                                ...gallery[index],
                                copyOnClick: true,
                                copyMessage: 'Imagen copiada.',
                                gallery,
                                index,
                              });
                            },
                            title: 'Abrir imagen',
                          })
                        : c.jsx('div', {
                            className:
                              'w-full aspect-[4/5] bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 rounded-t-xl',
                            children: c.jsx('span', {
                              className: 'material-symbols-outlined text-[18px]',
                              children: 'image',
                            }),
                          }),
                      Number.isFinite(productPrice) &&
                        c.jsx('div', {
                          className:
                            'absolute inset-x-0 top-2 z-20 flex justify-center pointer-events-none',
                          children: c.jsxs('span', {
                            className:
                              'inline-flex items-center justify-center whitespace-nowrap rounded-full bg-white/82 dark:bg-slate-900/82 px-2 py-[3px] text-[10px] font-bold text-slate-800 dark:text-slate-100 border border-white/70 dark:border-slate-700/80 shadow-sm backdrop-blur-md',
                            children: ['$', formatAmount(productPrice)],
                          }),
                        }),
                      c.jsx('div', {
                        className:
                          'absolute inset-x-0 bottom-0 z-20 px-2 py-2',
                        children: [
                          c.jsx('p', {
                            className: 'inline-flex max-w-full truncate rounded-full bg-slate-800/95 px-2 py-1 text-[10px] font-bold text-white',
                            children: product.name,
                          }),
                          c.jsxs('div', {
                            className: 'mt-1 flex flex-wrap items-center gap-1',
                            children: [
                              c.jsx('span', {
                                className:
                                  'inline-flex max-w-full truncate rounded-full bg-slate-800/95 px-1.5 py-0.5 text-[9px] font-semibold text-slate-100',
                                children:
                                  product.shopping_name ||
                                  product.mission_name ||
                                  product.store_name ||
                                  'Sin shopping',
                              }),
                              (product.shopping_date || product.mission_date) &&
                                c.jsx('span', {
                                  className:
                                    'inline-flex shrink-0 rounded-full bg-slate-800/95 px-1.5 py-0.5 text-[9px] font-semibold text-slate-200',
                                  children: formatShipmentProductDate(
                                    product.shopping_date || product.mission_date,
                                  ),
                                }),
                            ],
                          }),
                        ],
                      }),
                      canEditBox &&
                        c.jsx('button', {
                          type: 'button',
                          onClick: (event) => {
                            event.stopPropagation();
                            toggleShipmentProductSelection(product);
                          },
                          className:
                            'absolute top-2 right-2 z-20 w-6 h-6 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/70',
                          children: c.jsx('span', {
                            className: 'material-symbols-outlined text-[14px]',
                            children: 'close',
                          }),
                        }),
                    ],
                  }),
                },
                `shipment-inline-product-${shipment.id}-${product.id}`,
              );
            }),
          })
        : c.jsx('p', {
            className: 'mt-1 text-xs text-sky-700/80 dark:text-sky-300/80',
            children: canEditBox
              ? 'Abre la galeria para elegir productos.'
              : 'Sin productos asignados.',
          }),
      hasMoreProducts &&
        c.jsx('button', {
          type: 'button',
          onClick: () =>
            setVisibleLimit((limit) =>
              Math.min(limit + SHIPMENT_PRODUCT_PREVIEW_LIMIT, selectedProducts.length),
            ),
          className:
            'mt-2 w-full rounded-lg border border-sky-100 bg-white/80 py-1.5 text-[11px] font-bold text-sky-700 hover:bg-sky-50 dark:border-sky-900 dark:bg-slate-900/70 dark:text-sky-300 dark:hover:bg-sky-950/40',
          children: `Ver mas productos (${visibleProducts.length} de ${selectedProducts.length})`,
        }),
    ],
  });
}

function ShipmentEvidenceGrid({
  shipment,
  openShipmentEvidencePicker,
  shipmentEvidenceUploadingId,
  openShipmentEvidenceMenuId,
  setOpenShipmentEvidenceMenuId,
  getShipmentEvidenceKind,
  openShipmentEvidenceReplacePicker,
  shipmentEvidenceReplacingId,
  deleteShipmentEvidence,
  shipmentEvidenceDeletingId,
  setFullscreenImage,
}) {
  const evidenceItems = shipment.evidence || [];
  const [visibleLimit, setVisibleLimit] = V.useState(SHIPMENT_EVIDENCE_PREVIEW_LIMIT);
  V.useEffect(() => {
    setVisibleLimit(SHIPMENT_EVIDENCE_PREVIEW_LIMIT);
  }, [shipment && shipment.id, evidenceItems.length]);
  const visibleEvidence = evidenceItems.slice(0, visibleLimit);
  const hasMoreEvidence = evidenceItems.length > visibleEvidence.length;

  return c.jsxs('div', {
    className: 'rounded-lg bg-violet-50 dark:bg-violet-950/20 px-2.5 py-1.5',
    children: [
      c.jsxs('div', {
        className: 'flex items-center justify-between gap-2',
        children: [
          c.jsx('p', {
            className:
              'text-[10px] uppercase font-bold text-violet-700 dark:text-violet-300',
            children: 'Evidencia',
          }),
          c.jsxs('button', {
            type: 'button',
            onClick: () => openShipmentEvidencePicker(shipment),
            disabled: shipmentEvidenceUploadingId === shipment.id,
            className:
              'inline-flex items-center gap-1 text-[10px] font-bold text-violet-700 dark:text-violet-300 disabled:opacity-60',
            children: [
              c.jsx('span', {
                className: `material-symbols-outlined text-[13px] ${shipmentEvidenceUploadingId === shipment.id ? 'animate-spin' : ''}`,
                children:
                  shipmentEvidenceUploadingId === shipment.id
                    ? 'progress_activity'
                    : 'add',
              }),
              'Agregar',
            ],
          }),
        ],
      }),
      evidenceItems.length > 0
        ? c.jsx('div', {
            className: 'mt-2 grid grid-cols-3 sm:grid-cols-4 gap-1.5',
            children: visibleEvidence.map((evidenceItem) => {
              const evidenceKind = getShipmentEvidenceKind(evidenceItem);
              return c.jsxs(
                'div',
                {
                  className:
                    'relative overflow-visible rounded-xl border border-violet-100 dark:border-violet-900 bg-white/90 dark:bg-slate-900/80',
                  children: [
                    c.jsxs('div', {
                      className: 'absolute top-1.5 right-1.5 z-20',
                      'data-shipment-evidence-menu': '1',
                      children: [
                        c.jsx('button', {
                          type: 'button',
                          onClick: (event) => {
                            event.stopPropagation();
                            setOpenShipmentEvidenceMenuId((currentId) =>
                              currentId === evidenceItem.id ? null : evidenceItem.id,
                            );
                          },
                          className:
                            'w-5 h-5 rounded-full bg-white/38 text-gray-700 hover:bg-white/56 border border-white/35 shadow-sm backdrop-blur-[2px] flex items-center justify-center',
                          'aria-label': 'Opciones de evidencia',
                          title: 'Opciones de evidencia',
                          children: c.jsx('span', {
                            className: 'material-symbols-outlined text-[12px]',
                            children: 'more_vert',
                          }),
                        }),
                        openShipmentEvidenceMenuId === evidenceItem.id &&
                          c.jsxs('div', {
                            className:
                              'absolute right-0 top-7 z-30 w-36 rounded-xl border border-slate-200 bg-white shadow-lg p-1 dark:border-slate-700 dark:bg-slate-900',
                            children: [
                              c.jsxs('button', {
                                type: 'button',
                                onClick: (event) => {
                                  event.stopPropagation();
                                  openShipmentEvidenceReplacePicker(
                                    shipment,
                                    evidenceItem,
                                  );
                                },
                                disabled:
                                  shipmentEvidenceReplacingId === evidenceItem.id,
                                className: `w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-blue-700 dark:text-blue-200 ${shipmentEvidenceReplacingId === evidenceItem.id ? 'opacity-60 cursor-wait bg-blue-50 dark:bg-blue-950/30' : 'hover:bg-blue-50 dark:hover:bg-blue-950/30'}`,
                                children: [
                                  c.jsx('span', {
                                    className: `material-symbols-outlined text-[14px] ${shipmentEvidenceReplacingId === evidenceItem.id ? 'animate-spin' : ''}`,
                                    children:
                                      shipmentEvidenceReplacingId === evidenceItem.id
                                        ? 'progress_activity'
                                        : 'edit',
                                  }),
                                  shipmentEvidenceReplacingId === evidenceItem.id
                                    ? 'Cambiando'
                                    : 'Cambiar',
                                ],
                              }),
                              c.jsxs('button', {
                                type: 'button',
                                onClick: (event) => {
                                  event.stopPropagation();
                                  deleteShipmentEvidence(shipment, evidenceItem.id);
                                },
                                disabled:
                                  shipmentEvidenceDeletingId === evidenceItem.id,
                                className: `w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-red-700 dark:text-red-300 ${shipmentEvidenceDeletingId === evidenceItem.id ? 'opacity-60 cursor-wait bg-red-50 dark:bg-red-950/30' : 'hover:bg-red-50 dark:hover:bg-red-950/30'}`,
                                children: [
                                  c.jsx('span', {
                                    className: `material-symbols-outlined text-[14px] ${shipmentEvidenceDeletingId === evidenceItem.id ? 'animate-spin' : ''}`,
                                    children:
                                      shipmentEvidenceDeletingId === evidenceItem.id
                                        ? 'progress_activity'
                                        : 'delete',
                                  }),
                                  shipmentEvidenceDeletingId === evidenceItem.id
                                    ? 'Eliminando'
                                    : 'Eliminar',
                                ],
                              }),
                            ],
                          }),
                      ],
                    }),
                    evidenceKind === 'VIDEO'
                      ? c.jsx('video', {
                          src: resolveMediaUrl(evidenceItem.file),
                          controls: true,
                          preload: 'metadata',
                          className: 'w-full aspect-square bg-black object-cover',
                        })
                      : c.jsx('img', {
                          src: resolveThumbUrl(evidenceItem.file),
                          "data-original": resolveMediaUrl(evidenceItem.file),
                          onError: fallbackToOriginalImage,
                          loading: 'lazy',
                          decoding: 'async',
                          onClick: () =>
                            setFullscreenImage({
                              url: resolveMediaUrl(evidenceItem.file),
                              copyOnClick: true,
                              copyMessage: 'Evidencia copiada.',
                            }),
                          className: 'w-full aspect-square object-cover cursor-zoom-in',
                        }),
                    c.jsxs('div', {
                      className:
                        'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-1.5 py-1 flex items-end justify-between gap-1',
                      children: [
                        c.jsx('span', {
                          className: 'text-[9px] font-bold uppercase text-white/90',
                          children: evidenceKind === 'VIDEO' ? 'Video' : 'Imagen',
                        }),
                        c.jsx('span', { className: 'inline-flex h-5 w-5 shrink-0' }),
                      ],
                    }),
                  ],
                },
                `shipment-evidence-${shipment.id}-${evidenceItem.id}`,
              );
            }),
          })
        : c.jsx('p', {
            className: 'mt-1 text-xs text-violet-700/80 dark:text-violet-300/80',
            children: 'Sin evidencia cargada.',
          }),
      hasMoreEvidence &&
        c.jsx('button', {
          type: 'button',
          onClick: () =>
            setVisibleLimit((limit) =>
              Math.min(limit + SHIPMENT_EVIDENCE_PREVIEW_LIMIT, evidenceItems.length),
            ),
          className:
            'mt-2 w-full rounded-lg border border-violet-100 bg-white/80 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-violet-50 dark:border-violet-900 dark:bg-slate-900/70 dark:text-violet-300 dark:hover:bg-violet-950/40',
          children: `Ver mas evidencia (${visibleEvidence.length} de ${evidenceItems.length})`,
        }),
    ],
  });
}

function ShipmentExpandedPanel(props) {
  const {
    shipment,
    hasHydratedDetail,
    isLoadingDetail,
    formState: rootFormState,
    canEditBox,
    selectedProducts,
    updateShipmentForm: updateRootForm,
    getClientShipmentAddressOptions,
    resetExpandedShipmentForm,
    shipmentSaving,
    saveShipmentEditor,
  } = props;

  const [activeBox, setActiveBox] = V.useState(1);
  const selectedBox = activeBox === 2 && rootFormState?.second_package ? 2 : 1;
  const formState = selectedBox === 2 ? { ...rootFormState, ...createShipmentPackage(rootFormState.second_package) } : rootFormState;
  const updateShipmentForm = (field, value) => {
    if (selectedBox === 2 && SHIPMENT_PACKAGE_FIELDS.includes(field)) {
      updateRootForm('second_package', { ...rootFormState.second_package, [field]: value });
    } else updateRootForm(field, value);
  };

  if (!hasHydratedDetail) {
    return c.jsxs('div', {
      className: 'space-y-2.5 pt-2 pb-1 text-xs text-text-sub',
      children: [
        c.jsxs('div', {
          className:
            'rounded-xl border border-border-light dark:border-border-dark bg-slate-50/70 dark:bg-slate-900/40 px-3 py-3 flex items-center gap-2',
          children: [
            c.jsx('span', {
              className: `material-symbols-outlined text-[16px] ${isLoadingDetail ? 'animate-spin' : ''}`,
              children: isLoadingDetail ? 'progress_activity' : 'hourglass_top',
            }),
            c.jsx('span', {
              children: isLoadingDetail
                ? 'Cargando detalle del envio...'
                : 'Preparando detalle del envio...',
            }),
          ],
        }),
      ],
    });
  }

  const shipmentTrackingUrl = getShipmentTrackingUrl(
    formState.carrier,
    formState.tracking_number,
  );

  return c.jsxs('div', {
    className: 'space-y-2.5 pt-0.5',
    children: [
      rootFormState.second_package && c.jsxs('div', {
        className: 'flex items-center gap-1 text-xs',
        role: 'group', 'aria-label': 'Caja del envío',
        children: [
          ...[1, 2].map((box) => c.jsx('button', {
            type: 'button', onClick: () => setActiveBox(box), 'aria-pressed': selectedBox === box,
            className: `rounded-lg border px-3 py-1.5 font-semibold ${selectedBox === box ? 'border-primary bg-primary/10 text-primary' : 'border-border-light text-text-sub dark:border-border-dark'}`,
            children: `Caja ${box}`,
          }, box)),
          c.jsx('button', {
            type: 'button', disabled: shipmentSaving, title: 'Quitar segunda caja (se aplica al guardar)',
            'aria-label': 'Quitar segunda caja',
            onClick: () => { updateRootForm('second_package', null); setActiveBox(1); },
            className: 'ml-auto rounded-lg px-2 py-1 text-text-sub hover:text-red-600',
            children: 'Quitar caja 2',
          }),
        ],
      }),
      c.jsx(ShipmentInternalComment, { value: formState.internal_comment, onChange: (value) => updateShipmentForm('internal_comment', value) }),
      c.jsxs('div', {
        className: 'grid grid-cols-1 sm:grid-cols-2 gap-2',
        children: [
          c.jsxs('div', {
            className: 'flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-900/50 px-2.5 py-2',
            children: [
          !rootFormState.second_package && c.jsx('button', {
            type: 'button', disabled: shipmentSaving,
            'aria-label': 'Agregar segunda caja', title: 'Agregar segunda caja',
            className: 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-light text-text-sub hover:text-primary dark:border-border-dark',
            onClick: () => { updateRootForm('second_package', createShipmentPackage({ carrier: rootFormState.carrier })); setActiveBox(2); },
            children: c.jsx('span', { className: 'material-symbols-outlined text-[18px]', children: 'add' }),
          }),
          c.jsxs('label', {
            className: 'min-w-0 flex-1',
            children: [
              c.jsx('p', {
                className: 'text-[10px] uppercase font-bold text-text-sub',
                children: 'Paqueteria',
              }),
              c.jsx('select', {
                value: formState.carrier,
                onChange: (event) =>
                  updateShipmentForm('carrier', event.target.value),
                className:
                  'mt-1 w-full bg-transparent text-xs font-semibold outline-none',
                children: SHIPMENT_CARRIER_OPTIONS.map((option) =>
                  c.jsx(
                    'option',
                    { value: option.value, children: option.label },
                    `shipment-inline-carrier-${option.value || 'empty'}`,
                  ),
                ),
              }),
            ],
          }),
            ],
          }),
          c.jsxs('label', {
            className: 'rounded-lg bg-slate-50 dark:bg-slate-900/50 px-2.5 py-2',
            children: [
              c.jsx('p', {
                className: 'text-[10px] uppercase font-bold text-text-sub',
                children: 'Guia',
              }),
              c.jsxs('div', {
                className: 'mt-1 flex items-center gap-2',
                children: [
                  c.jsx('input', {
                    type: 'text',
                    value: formState.tracking_number,
                    onChange: (event) =>
                      updateShipmentForm('tracking_number', event.target.value),
                    placeholder: 'Numero de rastreo',
                    className:
                      'min-w-0 flex-1 bg-transparent text-xs font-semibold outline-none',
                  }),
                  shipmentTrackingUrl &&
                    c.jsxs('a', {
                      href: shipmentTrackingUrl,
                      target: '_blank',
                      rel: 'noreferrer',
                      onClick: (event) => event.stopPropagation(),
                      className:
                        'shrink-0 inline-flex items-center gap-0.5 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100 dark:bg-sky-950/30 dark:text-sky-300 dark:hover:bg-sky-900/40',
                      title: 'Abrir rastreo de guia',
                      children: [
                        c.jsx('span', {
                          className: 'material-symbols-outlined text-[13px]',
                          children: 'open_in_new',
                        }),
                        'Rastrear',
                      ],
                    }),
                ],
              }),
            ],
          }),
        ],
      }),
      c.jsxs('div', {
        className: 'grid grid-cols-1 sm:grid-cols-4 gap-2',
        children: [
          c.jsxs('label', {
            className: 'rounded-lg bg-slate-50 dark:bg-slate-900/50 px-2.5 py-2',
            children: [
              c.jsx('p', {
                className: 'text-[10px] uppercase font-bold text-text-sub',
                children: 'Status',
              }),
              c.jsx('select', {
                value: formState.status,
                onChange: (event) =>
                  updateShipmentForm('status', event.target.value),
                style: DARK_NATIVE_SELECT_STYLE,
                className:
                  'mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white outline-none focus:ring-2 focus:ring-primary/40',
                children: [
                  c.jsx(
                    'option',
                    {
                      value: 'PENDING',
                      style: NATIVE_DROPDOWN_OPTION_STYLE,
                      children: 'Pendiente',
                    },
                    'shipment-inline-status-pending',
                  ),
                  c.jsx(
                    'option',
                    {
                      value: 'SHIPPED',
                      style: NATIVE_DROPDOWN_OPTION_STYLE,
                      children: 'Enviado',
                    },
                    'shipment-inline-status-shipped',
                  ),
                  c.jsx(
                    'option',
                    {
                      value: 'DELIVERED',
                      style: NATIVE_DROPDOWN_OPTION_STYLE,
                      children: 'Entregado',
                    },
                    'shipment-inline-status-delivered',
                  ),
                  c.jsx(
                    'option',
                    {
                      value: 'CANCELLED',
                      style: NATIVE_DROPDOWN_OPTION_STYLE,
                      children: 'Cancelado',
                    },
                    'shipment-inline-status-cancelled',
                  ),
                ],
              }),
            ],
          }),
          c.jsxs('label', {
            className: 'rounded-lg bg-amber-50 dark:bg-amber-950/20 px-2.5 py-2',
            children: [
              c.jsx('p', {
                className:
                  'text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300',
                children: 'Costo de compra',
              }),
              c.jsx('input', {
                type: 'text',
                inputMode: 'decimal',
                value: formState.guide_price,
                onChange: (event) =>
                  updateShipmentForm('guide_price', event.target.value),
                placeholder: '0.00',
                className:
                  'mt-1 w-full bg-transparent text-xs font-semibold text-amber-800 dark:text-amber-200 outline-none',
              }),
            ],
          }),
          c.jsxs('label', {
            className:
              'rounded-lg bg-emerald-50 dark:bg-emerald-950/20 px-2.5 py-2',
            children: [
              c.jsx('p', {
                className:
                  'text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300',
                children: 'Costo de venta',
              }),
              c.jsx('input', {
                type: 'text',
                inputMode: 'decimal',
                value: formState.client_price,
                onChange: (event) =>
                  updateShipmentForm('client_price', event.target.value),
                placeholder: '0.00',
                className:
                  'mt-1 w-full bg-transparent text-xs font-semibold text-emerald-800 dark:text-emerald-200 outline-none',
              }),
            ],
          }),
          c.jsxs('div', {
            className: 'flex min-w-0 items-center justify-between gap-1 rounded-lg bg-sky-50 px-2.5 py-2 dark:bg-sky-950/20',
            children: [
              c.jsxs('div', {
                className: 'min-w-0',
                children: [
                  c.jsx('p', {
                    className: 'text-[10px] uppercase font-bold text-sky-700 dark:text-sky-300',
                    children: 'Items',
                  }),
                  c.jsxs('p', {
                    className: 'mt-1 text-xs font-semibold text-sky-800 dark:text-sky-100',
                    children: [selectedProducts.length || 0, ' producto(s)'],
                  }),
                ],
              }),
              c.jsx('button', {
                type: 'button',
                onClick: saveShipmentEditor,
                disabled: shipmentSaving,
                'aria-label': shipmentSaving ? 'Guardando cambios' : 'Guardar cambios',
                title: shipmentSaving ? 'Guardando cambios' : 'Guardar cambios',
                className: 'shipment-save-button flex shrink-0 items-center justify-center border border-slate-200 bg-white text-primary hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800',
                children: c.jsx('span', {
                  className: `material-symbols-outlined text-[17px] ${shipmentSaving ? 'animate-spin' : ''}`,
                  'aria-hidden': true,
                  children: shipmentSaving ? 'progress_activity' : 'save',
                }),
              }),
            ],
          }),
        ],
      }),
      c.jsxs('div', {
        className: 'grid grid-cols-1 gap-2',
        children: [
          c.jsxs('label', {
            className: 'rounded-lg bg-violet-50 dark:bg-violet-950/20 px-2.5 py-2',
            children: [
              c.jsx('p', {
                className:
                  'text-[10px] uppercase font-bold text-violet-700 dark:text-violet-300',
                children: 'Incluye seguro',
              }),
              c.jsxs('button', {
                type: 'button',
                role: 'switch',
                'aria-checked': formState.includes_insurance,
                onClick: () =>
                  updateShipmentForm(
                    'includes_insurance',
                    !formState.includes_insurance,
                  ),
                className:
                  `mt-1 inline-flex h-10 w-full items-center justify-between rounded-xl border px-3 text-xs font-semibold transition ${formState.includes_insurance ? 'border-primary/40 bg-primary/10 text-primary' : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'}`,
                children: [
                  c.jsx('span', {
                    children: formState.includes_insurance ? 'Sí' : 'No',
                  }),
                  c.jsx('span', {
                    className:
                      `inline-flex h-5 w-10 items-center rounded-full p-0.5 transition ${formState.includes_insurance ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-600'}`,
                    children: c.jsx('span', {
                      className:
                        `h-4 w-4 rounded-full bg-white shadow transition ${formState.includes_insurance ? 'translate-x-5' : 'translate-x-0'}`,
                    }),
                  }),
                ],
              }),
            ],
          }),
          formState.includes_insurance &&
            c.jsxs('div', {
              className: 'grid grid-cols-1 sm:grid-cols-2 gap-2',
              children: [
                c.jsxs('label', {
                  className: 'rounded-lg bg-amber-50 dark:bg-amber-950/20 px-2.5 py-2',
                  children: [
                    c.jsx('p', {
                      className:
                        'text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300',
                      children: 'Costo del seguro',
                    }),
                    c.jsx('input', {
                      type: 'text',
                      inputMode: 'decimal',
                      value: formState.insurance_price,
                      onChange: (event) =>
                        updateShipmentForm('insurance_price', event.target.value),
                      placeholder: '0.00',
                      className:
                        'mt-1 w-full bg-transparent text-xs font-semibold text-amber-800 dark:text-amber-200 outline-none',
                    }),
                  ],
                }),
                c.jsxs('label', {
                  className:
                    'rounded-lg bg-emerald-50 dark:bg-emerald-950/20 px-2.5 py-2',
                  children: [
                    c.jsx('p', {
                      className:
                        'text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300',
                      children: 'Costo de venta',
                    }),
                    c.jsx('input', {
                      type: 'text',
                      inputMode: 'decimal',
                      value: formState.insurance_sale_price,
                      onChange: (event) =>
                        updateShipmentForm('insurance_sale_price', event.target.value),
                      placeholder: '0.00',
                      className:
                        'mt-1 w-full bg-transparent text-xs font-semibold text-emerald-800 dark:text-emerald-200 outline-none',
                    }),
                  ],
                }),
              ],
            }),
        ],
      }),
      c.jsx('div', {
        className:
          'grid grid-cols-4 gap-2 rounded-lg bg-slate-50 dark:bg-slate-900/40 px-2.5 py-2',
        children: [
          ['package_length', 'Largo CM'],
          ['package_width', 'Ancho CM'],
          ['package_height', 'Alto CM'],
          ['package_weight', 'Peso KG'],
        ].map(([field, label]) =>
          c.jsxs(
            'label',
            {
              className: 'block min-w-0',
              children: [
                c.jsx('p', {
                  className:
                    'text-center text-[9px] uppercase font-bold text-text-sub',
                  children: label,
                }),
                c.jsx('input', {
                  type: 'text',
                  inputMode: 'decimal',
                  value: formState[field] || '',
                  onChange: (event) => updateShipmentForm(field, event.target.value),
                  className:
                    'mt-1 h-7 w-full rounded-md border border-slate-200 bg-white px-1 text-center text-xs font-semibold text-text-main outline-none focus:ring-2 focus:ring-primary/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100',
                }),
              ],
            },
            `shipment-inline-package-${field}`,
          ),
        ),
      }),
      c.jsxs('label', {
        className:
          'block rounded-lg bg-gray-50 dark:bg-gray-900/40 px-2.5 py-2',
        children: [
          c.jsx('p', {
            className: 'text-[10px] uppercase font-bold text-text-sub',
            children: 'Direccion de envio',
          }),
          getClientShipmentAddressOptions(formState.client).length > 1 &&
            c.jsxs('select', {
              value: formState.shipping_address,
              onChange: (event) =>
                updateShipmentForm('shipping_address', event.target.value),
              style: DARK_NATIVE_SELECT_STYLE,
              className:
                'mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white outline-none focus:ring-2 focus:ring-primary/40',
              children: getClientShipmentAddressOptions(formState.client).map(
                (address, index) =>
                  c.jsx(
                    'option',
                    {
                      value: address,
                      style: NATIVE_DROPDOWN_OPTION_STYLE,
                      children: address,
                    },
                    `shipment-inline-address-${index}`,
                  ),
              ),
            }),
          c.jsx('textarea', {
            rows: 2,
            value: formState.shipping_address,
            onChange: (event) =>
              updateShipmentForm('shipping_address', event.target.value),
            className:
              'mt-1 w-full bg-transparent text-xs text-text-main dark:text-slate-200 outline-none resize-none whitespace-pre-wrap',
            placeholder: 'Sin direccion capturada',
          }),
        ],
      }),
      c.jsx(ShipmentProductsGrid, props),
      c.jsx('div', {
        className: 'flex justify-end',
        children: c.jsx('button', {
          type: 'button',
          onClick: () => resetExpandedShipmentForm(shipment),
          disabled: shipmentSaving,
          className: 'rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold hover:bg-slate-200 disabled:opacity-60 dark:bg-slate-800 dark:hover:bg-slate-700',
          children: 'Restablecer',
        }),
      }),
      c.jsx(ShipmentEvidenceGrid, props),
    ],
  });
}

const ShipmentsSection = V.memo(function ShipmentsSection() {
  const ctx = useShipmentsContext() || DEFAULT_CONTEXT;
  const {
    shipments,
    shipmentSearch,
    setShipmentSearch,
    shipmentSort,
    setShipmentSort,
    shipmentTotalCount,
    shipmentHasNextPage,
    shipmentLoading,
    loadMoreShipments,
    isDesktopLayout,
    openShipmentEditor,
    isShipmentExpanded,
    shipmentHasHydratedDetail,
    shipmentDetailLoadingIds,
    shipmentForm,
    getShipmentFormState,
    shipmentSelectedProducts,
    toggleExpandedShipment,
    openShipmentEvidencePicker,
    shipmentEvidenceUploadingId,
    copyClientShipmentHistoryLink,
    sendShipmentWhatsApp,
    sentShipmentWhatsAppIds,
    sendingShipmentWhatsAppId,
    copiedClientShareLinks,
    deleteShipment,
    formatAmount,
    getShipmentSalePriceAmount,
    updateShipmentForm,
    resetExpandedShipmentForm,
    shipmentSaving,
    saveShipmentEditor,
    saveShipmentPaymentDate,
    getClientShipmentAddressOptions,
    toggleShipmentProductSelection,
    openShipmentEvidenceMenuId,
    setOpenShipmentEvidenceMenuId,
    getShipmentEvidenceKind,
    openShipmentEvidenceReplacePicker,
    shipmentEvidenceReplacingId,
    deleteShipmentEvidence,
    shipmentEvidenceDeletingId,
    setFullscreenImage,
    openProductStatusId,
    setOpenProductStatusId,
    setOpenProductMenuId,
    setOpenProductInfoId,
    setShipmentProductPickerOpen,
    getProductStatusChipClassName,
    getProductStatusLabel,
    productStatusUpdatingId,
    setShipmentProductStatusQuick,
    getProductPaymentAmount,
    clientBalances,
    clientBalanceLoadingIds,
    clientBalanceErrors,
  } = { ...DEFAULT_CONTEXT, ...ctx };

  return c.jsxs('div', {
    className: 'modern-ui modern-shipments space-y-4',
    children: [
      c.jsxs('div', {
        className: 'modern-heading flex items-center justify-between mb-2',
        children: [
          c.jsxs('div', {
            children: [
              c.jsxs('p', {
                className: 'text-xs text-text-sub',
                children: ['Total: ', shipmentTotalCount],
              }),
            ],
          }),
          c.jsxs('button', {
            onClick: () => openShipmentEditor(),
            className:
              'modern-button modern-button--primary bg-primary/10 hover:bg-primary/20 text-primary px-4 py-2 rounded-lg font-bold text-sm flex items-center gap-2 transition',
            children: [
              c.jsx('span', {
                className: 'material-symbols-outlined text-[18px]',
                children: 'add',
              }),
              ' Nuevo',
            ],
          }),
        ],
      }),
      c.jsxs('div', {
        className: 'modern-toolbar flex gap-2',
        children: [
          c.jsxs('div', {
            className: 'relative flex-1',
            children: [
              c.jsx('span', {
                className:
                  'material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400',
                children: 'search',
              }),
              c.jsx('input', {
                type: 'text',
                placeholder: 'Buscar envio, cliente o guia...',
                value: shipmentSearch,
                onChange: (event) => setShipmentSearch(event.target.value),
                className:
                  'modern-search-input w-full pl-10 pr-4 py-3 bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-700 rounded-xl outline-none focus:ring-2 focus:ring-primary/50 transition-shadow',
              }),
            ],
          }),
          c.jsx('select', {
            value: shipmentSort,
            onChange: (event) => setShipmentSort(event.target.value),
            className: 'modern-filter w-36 rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm font-semibold text-text-main outline-none focus:ring-2 focus:ring-primary/50 dark:border-gray-700 dark:bg-surface-dark dark:text-white',
            children: [['NUMBER', 'Número'], ['UPDATED', 'Último cambio']].map(([value, label]) => c.jsx('option', { value, children: label }, value)),
          }),
        ],
      }),
      shipments.length === 0 && !shipmentLoading
        ? c.jsx('div', {
            className:
              'text-center py-12 bg-surface-light dark:bg-surface-dark rounded-xl border border-border-light border-dashed',
            children: c.jsx('p', {
              className: 'text-gray-500 text-sm',
              children: 'No hay envios definidos o coincidentes.',
            }),
          })
        : c.jsx('div', {
            className: isDesktopLayout
              ? 'modern-list modern-list--desktop grid grid-cols-1 xl:grid-cols-2 gap-4'
              : 'modern-list space-y-2',
            children: shipments.map((shipment) => {
              const isExpanded = isShipmentExpanded(shipment.id);
              const whatsappSent = isShipmentWhatsAppSent(shipment, sentShipmentWhatsAppIds);
              const whatsappLabel = whatsappSent ? 'WhatsApp enviado · Volver a enviar' : 'Enviar link del envío por WhatsApp';
              const clientBalance = isExpanded ? Number(clientBalances[shipment.client]) || 0 : 0;
              const clientBalanceLoading = isExpanded && clientBalanceLoadingIds.includes(Number(shipment.client));
              const clientBalanceError = isExpanded && clientBalanceErrors[shipment.client];
              const hasHydratedDetail = shipmentHasHydratedDetail(shipment);
              const isLoadingDetail = shipmentDetailLoadingIds.includes(Number(shipment.id));
              const formState = isExpanded
                ? hasHydratedDetail && Number(shipmentForm.id) === Number(shipment.id)
                  ? shipmentForm
                  : hasHydratedDetail
                    ? getShipmentFormState(shipment)
                    : null
                : null;
              const canEditBox = canEditShipmentBox(shipment);
              const canDeleteShipment = String(shipment.status || '').toUpperCase() === 'PENDING';
              const selectedProducts = isExpanded
                ? hasHydratedDetail && Number(shipmentForm.id) === Number(shipment.id)
                  ? shipmentSelectedProducts
                  : hasHydratedDetail
                    ? shipment.products_detail || []
                    : []
                : [];
              return c.jsxs(
                'div',
                {
                  className: `modern-card modern-shipment-card rounded-xl border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark px-3 py-2.5 shadow-sm ${isDesktopLayout ? 'h-full rounded-2xl' : ''}`,
                  children: [
                    c.jsxs('div', {
                      className: isDesktopLayout
                        ? 'flex items-start justify-between gap-3'
                        : 'flex flex-col gap-2',
                      children: [
                        c.jsxs('div', {
                          className: isDesktopLayout ? 'min-w-0 flex-1' : 'w-full min-w-0',
                          children: [
                            c.jsxs('p', {
                              className: isDesktopLayout
                                ? 'flex flex-wrap items-center gap-1.5 text-base font-bold text-text-main dark:text-white'
                                : 'flex flex-wrap items-center gap-1.5 text-sm font-bold text-text-main dark:text-white',
                              children: [
                                c.jsx('span', { className: 'min-w-0 break-words', children: shipment.client_name || 'Cliente' }),
                                shipment.second_package && c.jsx('span', { className: 'shrink-0 text-[11px] font-semibold text-primary', children: '2 cajas' }),
                                Number(shipment.id) > 0
                                  ? c.jsxs('span', {
                                      className: 'inline-flex shrink-0 rounded-md border border-slate-300 bg-slate-100 px-2 py-1 align-middle text-[12px] font-bold leading-none text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
                                      title: Number(shipment.client_shipment_number) > 0 ? `Envio ${shipment.client_shipment_number} de este cliente` : 'Numero de envio',
                                      children: [
                                        `#${shipment.id}`,
                                        Number(shipment.client_shipment_number) > 0
                                          ? c.jsx('span', {
                                              className: 'ml-1 opacity-70',
                                              children: `· ${shipment.client_shipment_number}º`,
                                            })
                                          : '',
                                      ],
                                    })
                                  : '',
                              ],
                            }),
                            c.jsxs('p', {
                              className: 'shipment-meta flex min-w-0 items-center gap-1 text-[12px] text-slate-600 dark:text-slate-300',
                              children: [
                                c.jsxs('span', { className: 'min-w-0 truncate', children: [
                                  shipment.carrier || 'Paqueteria sin definir',
                                  ' - ',
                                  shipment.product_count || 0,
                                  ' items',
                                  Number(shipment.evidence_count || 0) > 0
                                    ? ` - ${shipment.evidence_count} evid.`
                                    : '',
                                ] }),
                                c.jsx('span', { 'aria-hidden': true, children: '·' }),
                                c.jsx(ShipmentPaymentDate, { shipment, onSave: saveShipmentPaymentDate }),
                              ],
                            }),
                            c.jsxs('div', {
                              className: 'mt-1 flex items-center gap-2 text-[12px]',
                              children: [
                                c.jsx('span', {
                                  className:
                                    'font-bold uppercase text-sky-700 dark:text-sky-300',
                                  children: getShipmentStatusLabel(shipment.status),
                                }),
                                c.jsxs('span', {
                                  className: 'font-semibold text-slate-700 dark:text-slate-200',
                                  children:
                                    getShipmentSalePriceAmount(shipment) <= 0
                                      ? 'Gratis'
                                      : ['$', formatAmount(getShipmentSalePriceAmount(shipment))],
                                }),
                              ],
                            }),
                          ],
                        }),
                        isExpanded &&
                          c.jsx('span', {
                            className: `shrink-0 rounded-xl border px-4 py-2 text-sm font-bold ${clientBalance < 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-200' : clientBalance > 0 ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/20 dark:text-rose-200' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-200'}`,
                            children: clientBalanceLoading ? 'Actualizando saldo...' : clientBalanceError ? 'Saldo no disponible' : clientBalance < 0 ? `A favor $${formatAmount(-clientBalance)}` : clientBalance > 0 ? `Deuda $${formatAmount(clientBalance)}` : 'Sin saldo',
                          }),
                        c.jsxs('div', {
                          className: isDesktopLayout
                            ? 'flex items-center gap-1'
                            : 'flex w-full items-center justify-end gap-0.5 pt-1',
                          children: [
                            c.jsx('button', {
                              type: 'button',
                              onClick: () => toggleExpandedShipment(shipment),
                              'aria-label': isExpanded ? 'Contraer envío' : 'Desplegar envío',
                              'aria-expanded': isExpanded,
                              title: isExpanded ? 'Contraer envío' : 'Desplegar envío',
                              className:
                                'w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
                              children: c.jsx('span', {
                                className: `material-symbols-outlined text-[16px] ui-disclosure-chevron ${isExpanded ? 'ui-disclosure-chevron-open' : ''}`,
                                children: 'expand_more',
                              }),
                            }),
                            c.jsx('button', {
                              type: 'button',
                              onClick: () => openShipmentEvidencePicker(shipment),
                              disabled: shipmentEvidenceUploadingId === shipment.id,
                              'aria-label': shipmentEvidenceUploadingId === shipment.id ? 'Subiendo evidencia' : 'Agregar evidencia',
                              className:
                                'w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60',
                              title: 'Agregar evidencia',
                              children: c.jsx('span', {
                                className: `material-symbols-outlined text-[16px] ${shipmentEvidenceUploadingId === shipment.id ? 'animate-spin' : ''}`,
                                children: shipmentEvidenceUploadingId === shipment.id ? 'progress_activity' : 'add',
                              }),
                            }),
                            c.jsx('button', {
                              type: 'button',
                              onClick: () => copyClientShipmentHistoryLink(shipment),
                              'aria-label': 'Copiar enlace del cliente con este envío abierto',
                              className:
                                'w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
                              title: 'Copiar link del cliente con este envio abierto',
                              children: c.jsx('span', {
                                className: 'material-symbols-outlined text-[16px]',
                                children: copiedClientShareLinks.includes(`shipment-client-history-share-${shipment.id}`)
                                  ? 'done'
                                  : 'link',
                              }),
                            }),
                            c.jsx('button', {
                              type: 'button',
                              onClick: () => sendShipmentWhatsApp(shipment),
                              disabled: sendingShipmentWhatsAppId !== null,
                              'aria-label': whatsappLabel,
                              title: whatsappLabel,
                              className:
                                'w-8 h-8 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-center justify-center disabled:opacity-60',
                              children: c.jsx('span', {
                                className: `material-symbols-outlined text-[16px] ${sendingShipmentWhatsAppId === shipment.id ? 'animate-spin' : ''}`,
                                'aria-hidden': true,
                                children: sendingShipmentWhatsAppId === shipment.id ? 'progress_activity' : whatsappSent ? 'done' : 'send',
                              }),
                            }),
                            c.jsx('button', {
                              type: 'button',
                              onClick: () => deleteShipment(shipment),
                              disabled: !canDeleteShipment,
                              'aria-label': canDeleteShipment ? 'Eliminar envío' : 'Solo se pueden eliminar envíos pendientes',
                              className:
                                'w-8 h-8 rounded-lg border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:cursor-not-allowed disabled:opacity-35',
                              title: canDeleteShipment ? 'Eliminar envio' : 'Solo se pueden eliminar envios pendientes',
                              children: c.jsx('span', {
                                className: 'material-symbols-outlined text-[16px]',
                                children: 'delete',
                              }),
                            }),
                          ],
                        }),
                      ],
                    }),
                    isExpanded &&
                      c.jsxs('div', {
                        className: 'mt-3 space-y-2',
                        children: [
                          c.jsx(ShipmentExpandedPanel, {
                            shipment,
                            hasHydratedDetail,
                            isLoadingDetail,
                            formState,
                            canEditBox,
                            selectedProducts,
                            updateShipmentForm,
                            getClientShipmentAddressOptions,
                            resetExpandedShipmentForm,
                            shipmentSaving,
                            saveShipmentEditor,
                            openShipmentEvidencePicker,
                            shipmentEvidenceUploadingId,
                            openShipmentEvidenceMenuId,
                            setOpenShipmentEvidenceMenuId,
                            getShipmentEvidenceKind,
                            openShipmentEvidenceReplacePicker,
                            shipmentEvidenceReplacingId,
                            deleteShipmentEvidence,
                            shipmentEvidenceDeletingId,
                            setFullscreenImage,
                            formatAmount,
                            resolveMediaUrl,
                            getProductPaymentAmount,
                            openProductStatusId,
                            setOpenProductStatusId,
                            setOpenProductMenuId,
                            setOpenProductInfoId,
                            setShipmentProductPickerOpen,
                            getProductStatusChipClassName,
                            getProductStatusLabel,
                            productStatusUpdatingId,
                            setShipmentProductStatusQuick,
                            toggleShipmentProductSelection,
                          }),
                        ],
                      }),
                  ],
                },
                shipment.id,
              );
            }),
          }),
      shipmentHasNextPage &&
        c.jsx('button', {
          type: 'button',
          onClick: loadMoreShipments,
          disabled: shipmentLoading,
          className: 'w-full rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm font-bold text-primary hover:bg-primary/10 disabled:cursor-wait disabled:opacity-60',
          children: shipmentLoading ? 'Cargando envios...' : 'Cargar 20 mas',
        }),
    ],
  });
});

export default ShipmentsSection;
