import ShipmentPackagesSummary from './ShipmentPackagesSummary.jsx';
import {
  V,
  c,
  isPdfMediaUrl,
  resolveMediaUrl,
  resolveThumbUrl,
  fallbackToOriginalImage,
  getShipmentStatusLabel,
} from '../utils.js';
import { sortShipmentEvidenceByNewest, sortShipmentProductsByNewest } from '../shipmentEvidence.js';

const FullscreenImageModal = V.lazy(() => import('./FullscreenImageModal.jsx'));

export default function PublicClientShareView({
  fullscreenImage,
  overlayBackdropClass,
  overlaySheetClass,
  dismissActiveOverlayRef,
  getFullscreenImageUrl,
  handleFullscreenImageCopy,
  setFullscreenImage,
  publicClientShareData,
  publicShareType,
  publicFocusedShipment,
  publicClientShareLoading,
  publicClientShareError,
  publicClientBalanceLabel,
  publicClientBalanceTotal,
  formatAmount,
  publicOrderedShipments,
  publicSelectedShipment,
  publicExpandedShipmentId,
  setPublicExpandedShipmentId,
  publicShipmentHistoryExpanded,
  setPublicShipmentHistoryExpanded,
  publicSelectedShipmentTrackingUrl,
  publicCanModifySelectedShipment,
  publicCanEditSelectedShipmentProducts,
  openShipmentEditor,
  getPublicShipmentSalePriceSummary,
  getShipmentEvidenceKind,
  openPublicProductGallery,
  openPublicPhotoGallery,
  hasPublicSalePrice,
  hasProductDiscountedFinalPrice,
  getProductBaseFinalPrice,
  formatProductQuickFinalPrice,
  getProductImagePrimaryPrice,
  publicPendingShipmentProducts,
  publicShipmentEditorOverlay,
  publicShipmentProductPickerOverlay,
}) {
    V.useEffect(() => {
      const rawName = String((publicClientShareData && publicClientShareData.client_name) || '');
      const cleanName = rawName
        .replace(/\d+/g, '')
        .replace(/^[\s#.:_\-–—()]+|[\s#.:_\-–—()]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      document.title = cleanName ? `Historial de ${cleanName}` : 'Historial';
      return () => {
        document.title = 'Compratelo con Pao';
      };
    }, [publicClientShareData]);

    return c.jsxs("div", {
      className:
        "public-client-history w-full min-h-[100dvh] bg-background-light dark:bg-background-dark flex justify-center px-4 py-6",
      children: [
        getFullscreenImageUrl(fullscreenImage) &&
        c.jsx(V.Suspense, {
          fallback: null,
          children: c.jsx(FullscreenImageModal, {
            fullscreenImage,
            overlayBackdropClass,
            overlaySheetClass,
            dismissActiveOverlayRef,
            getFullscreenImageUrl,
            handleFullscreenImageCopy,
            setFullscreenImage,
          }),
        }),
        c.jsxs("div", {
        className:
          "public-client-history-shell w-full max-w-[480px] rounded-3xl border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark shadow-xl overflow-hidden",
        children: [
          c.jsxs("div", {
            className:
              "public-client-history-header px-5 py-4 border-b border-border-light dark:border-border-dark bg-white/80 dark:bg-slate-900/70",
            children: [
              c.jsxs("div", {
                className: "flex items-start justify-between gap-3",
                children: [
                  c.jsxs("div", {
                    className: "min-w-0 flex-1",
                    children: [
              c.jsx("h1", {
                className: "public-client-name text-[22px] leading-tight font-bold text-text-main dark:text-white",
                children:
                  (publicClientShareData && publicClientShareData.client_name) ||
                  "Cliente",
              }),
              publicClientShareData &&
              publicShareType === "shipment" &&
              c.jsxs("p", {
                className: "mt-1 text-xs text-text-sub dark:text-slate-400",
                children: [
                  publicShareType === "shipment" && publicFocusedShipment
                    ? `Enfoque en envio #${publicFocusedShipment.id}`
                    : `${(publicClientShareData.shipments || []).length || 0} envíos y ${(
                        publicClientShareData.receipts || []
                      ).length || 0} tickets`,
                ],
              }),
              publicClientShareData &&
              publicShareType !== "shipment" &&
              c.jsxs("p", {
                className: "mt-1 text-xs text-text-sub dark:text-slate-400",
                children: [
                  `${(publicClientShareData.shipments || []).length || 0} ${(publicClientShareData.shipments || []).length === 1 ? "envío" : "envíos"}`,
                ],
              }),
                    ],
                  }),
                  publicClientShareData &&
                  c.jsxs("div", {
                    className: `shrink-0 min-w-[116px] rounded-2xl border px-3 py-2 text-right ${publicClientBalanceTotal < 0 ? "border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/20" : publicClientBalanceTotal > 0 ? "border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/20" : "border-border-light dark:border-border-dark bg-white/70 dark:bg-slate-900/60"}`,
                    children: [
                      c.jsx("p", {
                        className: "text-xs font-semibold text-text-sub",
                        children: "Saldo",
                      }),
                      c.jsx("p", {
                        className: `mt-1 text-[11px] font-bold ${publicClientBalanceTotal < 0 ? "text-emerald-700 dark:text-emerald-300" : publicClientBalanceTotal > 0 ? "text-rose-700 dark:text-rose-300" : "text-text-sub dark:text-slate-300"}`,
                        children: publicClientBalanceLabel,
                      }),
                      c.jsxs("p", {
                        className: `mt-1 text-base font-black ${publicClientBalanceTotal < 0 ? "text-emerald-800 dark:text-emerald-100" : publicClientBalanceTotal > 0 ? "text-rose-800 dark:text-rose-100" : "text-text-main dark:text-white"}`,
                        children: ["$", formatAmount(Math.abs(publicClientBalanceTotal))],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          publicClientShareLoading
            ? c.jsxs("div", {
                className: "px-5 py-12 text-center text-text-sub",
                children: [
                  c.jsx("span", {
                    className:
                      "material-symbols-outlined animate-spin text-3xl text-primary",
                    children: "progress_activity",
                  }),
                  c.jsx("p", {
                    className: "mt-3 text-sm font-medium",
                    children: "Cargando productos...",
                  }),
                ],
              })
            : publicClientShareError
              ? c.jsxs("div", {
                  className: "px-5 py-12 text-center",
                  children: [
                    c.jsx("span", {
                      className: "material-symbols-outlined text-4xl text-rose-500",
                      children: "lock",
                    }),
                    c.jsx("p", {
                      className: "mt-3 text-sm font-semibold text-rose-600",
                      children: publicClientShareError,
                    }),
                  ],
                })
              : c.jsxs("div", {
                  className: "public-client-history-content px-4 py-4 flex flex-col gap-3",
                  children: [
                    c.jsx("div", {
                      className: `public-client-history-detail order-2 ui-disclosure-panel ${
                        publicSelectedShipment ? "ui-disclosure-panel-open" : ""
                      }`,
                      children: c.jsx("div", {
                        className: "ui-disclosure-inner",
                        children: publicSelectedShipment &&
                        c.jsxs("div", {
                          className:
                            "rounded-2xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-900 px-4 py-3 space-y-2",
                          children: [
                        publicShareType !== "shipment" &&
                        c.jsx("button", {
                          type: "button",
                          onClick: () => setPublicExpandedShipmentId(null),
                          className:
                            "public-back-button inline-flex h-9 items-center gap-1 rounded-full bg-primary/10 pl-2 pr-4 text-[13px] font-semibold text-primary transition hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                          children: [
                            c.jsx("span", {
                              className: "material-symbols-outlined text-[20px]",
                              "aria-hidden": true,
                              children: "chevron_left",
                            }),
                            "Todos mis envíos",
                          ],
                        }),
                        c.jsxs("div", {
                          className: "flex items-center justify-between gap-3",
                          children: [
                            c.jsx("span", {
                              className: "text-sm font-semibold text-text-main dark:text-white",
                              children: "Estado del envío",
                            }),
                            c.jsx("span", {
                              className: "px-2.5 py-1 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200 text-xs font-semibold",
                              children: getShipmentStatusLabel(
                                publicSelectedShipment.status,
                              ),
                            }),
                          ],
                        }),
                        c.jsxs("div", {
                          className: "space-y-1",
                          children: [
                            publicSelectedShipment.second_package
                              ? c.jsx(ShipmentPackagesSummary, { shipment: publicSelectedShipment })
                              : c.jsxs(V.Fragment, { children: [
                            c.jsxs("p", {
                              className: "text-xs text-text-main dark:text-white",
                              children: [
                                publicSelectedShipment.carrier ||
                                  "Paqueteria",
                                publicSelectedShipment.tracking_number
                                  ? ` • ${publicSelectedShipment.tracking_number}`
                                  : "",
                              ],
                            }),
                            publicSelectedShipmentTrackingUrl &&
                            c.jsxs("a", {
                              href: publicSelectedShipmentTrackingUrl,
                              target: "_blank",
                              rel: "noreferrer noopener",
                              className:
                                "inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline",
                              children: [
                                c.jsx("span", {
                                  className:
                                    "material-symbols-outlined text-[14px]",
                                  children: "open_in_new",
                                }),
                                "Rastrear guia",
                              ],
                            }),
                            getPublicShipmentSalePriceSummary(
                              publicSelectedShipment,
                            ) &&
                            c.jsx("p", {
                              className:
                                "text-[11px] font-bold text-emerald-700 dark:text-emerald-300",
                              children: getPublicShipmentSalePriceSummary(
                                publicSelectedShipment,
                              ),
                            }),
                              ] }),
                            publicCanModifySelectedShipment &&
                            c.jsxs("button", {
                              type: "button",
                              onClick: () =>
                                publicCanEditSelectedShipmentProducts &&
                                openShipmentEditor(publicSelectedShipment),
                              disabled: !publicCanEditSelectedShipmentProducts,
                              title: publicCanEditSelectedShipmentProducts
                                ? "Modificar los productos de esta caja"
                                : "Solo se puede modificar mientras el envio esta pendiente",
                              className:
                                `inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                                  publicCanEditSelectedShipmentProducts
                                    ? "border-primary/20 bg-primary/10 text-primary hover:bg-primary/15"
                                    : "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500"
                                }`,
                              children: [
                                c.jsx("span", {
                                  className:
                                    "material-symbols-outlined text-[14px]",
                                  children: "edit",
                                }),
                                "Modificar caja",
                              ],
                            }),
                          ],
                        }),
                        publicSelectedShipment.shipping_address &&
                        c.jsxs("div", {
                          className:
                            "rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2",
                          children: [
                            c.jsx("p", {
                              className:
                                "text-xs font-semibold text-text-sub",
                              children: "Dirección de envío",
                            }),
                            c.jsx("p", {
                              className:
                                "text-xs text-text-main dark:text-slate-200 mt-0.5 whitespace-pre-wrap",
                              children: publicSelectedShipment.shipping_address,
                            }),
                          ],
                        }),
                        (publicSelectedShipment.evidence || []).length > 0 &&
                        c.jsxs("div", {
                          className:
                            "rounded-xl bg-violet-50 dark:bg-violet-950/20 px-3 py-2 space-y-2",
                          children: [
                            c.jsx("p", {
                              className:
                                "text-xs font-semibold text-violet-700 dark:text-violet-300",
                              children: "Evidencia del envío",
                            }),
                            c.jsx("div", {
                              className: "public-client-history-evidence grid grid-cols-2 gap-2",
                              children: sortShipmentEvidenceByNewest(publicSelectedShipment.evidence).map(
                                (o) => {
                                  const N = getShipmentEvidenceKind(o);
                                  return c.jsx(
                                    "div",
                                    {
                                      className:
                                        "overflow-hidden rounded-xl border border-violet-100 dark:border-violet-900 bg-white/90 dark:bg-slate-900/80 ui-media-card",
                                      children:
                                        N === "VIDEO"
                                          ? c.jsx("video", {
                                              src: resolveMediaUrl(o.file),
                                              controls: !0,
                                              preload: "metadata",
                                              className:
                                                "w-full aspect-[4/5] bg-black object-cover",
                                            })
                                          : c.jsx("img", {
                                              src: resolveThumbUrl(o.file),
                                              "data-original": resolveMediaUrl(o.file),
                                              onError: fallbackToOriginalImage,
                                              onClick: () =>
                                                openPublicPhotoGallery(
                                                  sortShipmentEvidenceByNewest(publicSelectedShipment.evidence)
                                                    .filter((item) => getShipmentEvidenceKind(item) !== "video")
                                                    .map((item) => resolveMediaUrl(item.file)),
                                                  resolveMediaUrl(o.file),
                                                ),
                                              className:
                                                "w-full aspect-[4/5] object-cover cursor-zoom-in",
                                            }),
                                    },
                                    `public-shipment-evidence-${o.id}`,
                                  );
                                },
                              ),
                            }),
                          ],
                        }),
                        (publicSelectedShipment.products_detail || []).length > 0 &&
                        c.jsxs("div", {
                          className: "space-y-2 pt-2",
                          children: [
                            c.jsx("p", {
                              className: "text-xs font-semibold text-text-sub",
                              children: `${(publicSelectedShipment.products_detail || []).length} ${
                                (publicSelectedShipment.products_detail || []).length === 1 ? "Producto" : "Productos"
                              }`,
                            }),
                            c.jsx("div", {
                              className: "public-client-history-products grid grid-cols-1 min-[420px]:grid-cols-2 gap-2",
                              children: sortShipmentProductsByNewest(publicSelectedShipment.products_detail).map(
                                (o) =>
                                  c.jsxs(
                                    "div",
                                    {
                                      className:
                                        "rounded-xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-900 p-2 flex gap-2 items-start ui-media-card",
                                      children: [
                                        o.image
                                          ? c.jsx("img", {
                                              src: resolveThumbUrl(o.image),
                                              "data-original": resolveMediaUrl(o.image),
                                              onError: fallbackToOriginalImage,
                                              onClick: () =>
                                                openPublicProductGallery(
                                                  sortShipmentProductsByNewest(publicSelectedShipment.products_detail),
                                                  o,
                                                ),
                                              className:
                                                "w-16 h-16 rounded-lg object-cover cursor-zoom-in shrink-0",
                                            })
                                          : c.jsx("div", {
                                              className:
                                                "w-16 h-16 rounded-lg bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-300 dark:text-slate-600 shrink-0",
                                              children: c.jsx("span", {
                                                className:
                                                  "material-symbols-outlined text-2xl",
                                                children: "image",
                                              }),
                                            }),
                                        c.jsxs("div", {
                                          className: "min-w-0 flex-1 pt-0.5",
                                          children: [
                                            c.jsx("p", {
                                              className:
                                                "text-[11px] font-semibold text-text-main dark:text-white line-clamp-2",
                                              children: o.name,
                                            }),
                                            hasPublicSalePrice(o) &&
                                            c.jsxs("p", {
                                              className:
                                                "mt-1 text-[13px] font-black text-emerald-700 dark:text-emerald-300",
                                              children: [
                                                "$",
                                                formatAmount(parseFloat(o.charged_price)),
                                              ],
                                            }),
                                            (o.shopping_date || o.mission_date) &&
                                            c.jsx("p", {
                                              className: "mt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-300",
                                              children: new Date(
                                                o.shopping_date || o.mission_date,
                                              ).toLocaleDateString(),
                                            }),
                                          ],
                                        }),
                                      ],
                                    },
                                    `selected-public-shipment-product-${o.id}`,
                                  ),
                              ),
                            }),
                          ],
                        }),
                          ],
                        }),
                      }),
                    }),
                    publicPendingShipmentProducts.length > 0 &&
                    c.jsxs("div", {
                      className:
                        "public-client-history-purchases order-3 rounded-2xl border border-[#E8D9B5] dark:border-[#5A4A2A] bg-[#FAF4E6] dark:bg-[#2A2418] px-4 py-3 space-y-3",
                      children: [
                        c.jsxs("div", {
                          className: "flex items-start justify-between gap-3",
                          children: [
                            c.jsxs("div", {
                              className: "flex items-start gap-2 min-w-0",
                              children: [
                                c.jsx("span", {
                                  className: "material-symbols-outlined mt-0.5 text-[20px] text-[#8A6A1F] dark:text-[#E2C27A]",
                                  "aria-hidden": true,
                                  children: "inventory_2",
                                }),
                                c.jsxs("div", {
                                  className: "min-w-0",
                                  children: [
                                    c.jsx("h3", {
                                      className: "text-[15px] font-bold leading-tight text-[#4A3A12] dark:text-[#F3E3BC]",
                                      children: "Por enviar",
                                    }),
                                    c.jsx("p", {
                                      className: "mt-0.5 text-xs text-[#7A6230] dark:text-[#D8C08A]",
                                      children: "Están en bodega.",
                                    }),
                                  ],
                                }),
                              ],
                            }),
                            c.jsxs("span", {
                              className: "shrink-0 rounded-full bg-white/70 dark:bg-black/20 px-2 py-0.5 text-xs font-semibold text-[#7A6230] dark:text-[#D8C08A]",
                              children: [
                                publicPendingShipmentProducts.length,
                                publicPendingShipmentProducts.length === 1 ? " producto" : " productos",
                              ],
                            }),
                          ],
                        }),
                        c.jsx("div", {
                          className: "public-client-history-pending-products grid grid-cols-2 gap-2 justify-items-stretch",
                          children: publicPendingShipmentProducts.map((o) =>
                            c.jsxs(
                              "div",
                              {
                                className:
                                  "relative w-full overflow-hidden rounded-2xl border border-[#E8D9B5] dark:border-[#5A4A2A] bg-slate-100 dark:bg-slate-900 aspect-square",
                                children: [
                                  o.image
                                    ? c.jsx("img", {
                                        src: resolveThumbUrl(o.image),
                                        "data-original": resolveMediaUrl(o.image),
                                        onError: fallbackToOriginalImage,
                                        onClick: () =>
                                          openPublicProductGallery(publicPendingShipmentProducts, o),
                                        className:
                                          "w-full h-full object-cover cursor-zoom-in",
                                      })
                                    : c.jsx("div", {
                                        className:
                                          "w-full h-full flex items-center justify-center text-amber-300 dark:text-amber-700",
                                        children: c.jsx("span", {
                                          className:
                                            "material-symbols-outlined text-[22px]",
                                          children: "image",
                                        }),
                                      }),
                                  c.jsx("div", {
                                    className:
                                      "absolute inset-0 bg-gradient-to-b from-black/18 via-transparent to-black/24 pointer-events-none",
                                  }),
                                  c.jsx("div", {
                                    className:
                                      "absolute left-0.5 top-0.5 right-0.5 z-10 pointer-events-none",
                                    children: c.jsx("div", {
                                      className:
                                        "inline-flex max-w-full rounded-xl bg-black/58 px-1.5 py-0.5 text-[8px] font-semibold leading-tight text-white backdrop-blur-sm",
                                      children: c.jsx("span", {
                                        className: "line-clamp-2 whitespace-normal break-words",
                                        children: o.name,
                                      }),
                                    }),
                                  }),
                                  hasPublicSalePrice(o) &&
                                  Number.isFinite(getProductImagePrimaryPrice(o)) &&
                                  c.jsx("div", {
                                    className:
                                      "absolute right-0.5 bottom-0.5 z-10 pointer-events-none",
                                    children: hasProductDiscountedFinalPrice(o)
                                      ? c.jsxs("div", {
                                        className:
                                          "inline-flex flex-col items-center gap-0 rounded-2xl bg-white/82 dark:bg-slate-900/82 px-1.5 py-0.5 text-slate-800 dark:text-slate-100 border border-white/70 dark:border-slate-700/80 shadow-sm backdrop-blur-md",
                                        children: [
                                          c.jsxs("span", {
                                            className:
                                              "whitespace-nowrap text-[7px] font-bold",
                                            children: [
                                              "Venta $",
                                              formatAmount(
                                                getProductBaseFinalPrice(o),
                                              ),
                                            ],
                                          }),
                                          c.jsxs("span", {
                                            className:
                                              "whitespace-nowrap text-[7px] font-black text-emerald-700 dark:text-emerald-300",
                                            children: [
                                              "isSignedIn/desc $",
                                              formatProductQuickFinalPrice(o),
                                            ],
                                          }),
                                        ],
                                      })
                                      : c.jsxs("span", {
                                        className:
                                          "inline-flex items-center justify-center whitespace-nowrap rounded-full bg-white/82 dark:bg-slate-900/82 px-1.5 py-[2px] text-[8px] font-bold text-slate-800 dark:text-slate-100 border border-white/70 dark:border-slate-700/80 shadow-sm backdrop-blur-md",
                                        children: [
                                          "$",
                                          formatAmount(
                                            getProductImagePrimaryPrice(o),
                                          ),
                                        ],
                                      }),
                                  }),
                                  (o.shopping_date || o.mission_date) &&
                                  c.jsx("div", {
                                    className:
                                      "absolute left-0.5 bottom-0.5 z-10 max-w-[58%] truncate rounded-full bg-black/54 px-1.5 py-[2px] text-[8px] font-bold text-white backdrop-blur-sm pointer-events-none",
                                    children: new Date(
                                      o.shopping_date || o.mission_date,
                                    ).toLocaleDateString(),
                                  }),
                                ],
                              },
                              `public-pending-product-${o.id}`,
                            ),
                          ),
                        }),
                      ],
                    }),
                    c.jsxs("div", {
                      className:
                        "public-client-history-list order-1 rounded-2xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-900 px-4 py-3 space-y-2",
                      children: [
                        c.jsxs("button", {
                          type: "button",
                          onClick: () =>
                            setPublicShipmentHistoryExpanded((o) => !o),
                          className:
                            "w-full flex items-center justify-between gap-2 text-left",
                          children: [
                            c.jsxs("div", {
                              className: "min-w-0",
                              children: [
                                c.jsx("h3", {
                                  className:
                                    "text-sm font-bold text-text-main dark:text-white",
                                  children: "Historial de envíos",
                                }),
                                c.jsxs("p", {
                                  className: "text-[11px] text-text-sub",
                                  children: [
                                    publicOrderedShipments.length,
                                    " total",
                                  ],
                                }),
                              ],
                            }),
                            c.jsx("span", {
                              className:
                                `material-symbols-outlined text-[18px] text-text-sub ui-disclosure-chevron ${
                                  publicShipmentHistoryExpanded
                                    ? "ui-disclosure-chevron-open"
                                    : ""
                                }`,
                              children: "expand_more",
                            }),
                          ],
                        }),
                        c.jsx("div", {
                          className: `ui-disclosure-panel ${
                            publicShipmentHistoryExpanded
                              ? "ui-disclosure-panel-open"
                              : ""
                          }`,
                          children: c.jsx("div", {
                            className: "ui-disclosure-inner",
                            children: publicOrderedShipments.length > 0
                          ? c.jsx("div", {
                              className: "public-client-history-list-items space-y-2",
                              children: publicOrderedShipments.map((o) =>
                                c.jsxs(
                                  "button",
                                  {
                                    type: "button",
                                    onClick: () =>
                                      setPublicExpandedShipmentId(Number(o.id)),
                                    className:
                                      `w-full text-left rounded-xl border px-3 py-2 transition ${Number(publicExpandedShipmentId) === Number(o.id) || Number(publicClientShareData.focus_shipment_id) === Number(o.id) ? "border-primary bg-primary/5" : "border-border-light dark:border-border-dark bg-slate-50/70 dark:bg-slate-800/50"}`,
                                    children: [
                                      c.jsxs("div", {
                                        className: "flex items-center justify-between gap-2",
                                        children: [
                                          c.jsxs("div", {
                                            className: "min-w-0",
                                            children: [
                                              c.jsx("p", {
                                                className:
                                                  "text-xs font-bold text-text-main dark:text-white truncate",
                                                children:
                                                  o.tracking_number ||
                                                  o.carrier ||
                                                  `Envio #${o.id}`,
                                              }),
                                              o.second_package && c.jsx(ShipmentPackagesSummary, { shipment: o, compact: true }),
                                              !o.second_package && getPublicShipmentSalePriceSummary(o) &&
                                              c.jsx("p", {
                                                className:
                                                  "mt-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300",
                                                children:
                                                  getPublicShipmentSalePriceSummary(o),
                                              }),
                                            ],
                                          }),
                                          c.jsxs("div", {
                                            className: "flex items-center gap-2 shrink-0",
                                            children: [
                                              c.jsx("span", {
                                                className:
                                                  "text-[11px] font-semibold text-sky-700 dark:text-sky-300",
                                                children: getShipmentStatusLabel(o.status),
                                              }),
                                              c.jsx("span", {
                                                className:
                                                  "material-symbols-outlined text-[18px] text-text-sub",
                                                children: "chevron_right",
                                              }),
                                            ],
                                          }),
                                        ],
                                      }),
                                      o.shipping_address &&
                                      c.jsx("p", {
                                        className:
                                          "mt-1 text-[11px] text-text-sub line-clamp-2",
                                        children: o.shipping_address,
                                      }),
                                    ],
                                  },
                                  `public-shipment-${o.id}`,
                                ),
                              ),
                            })
                          : c.jsx("div", {
                              className:
                                "rounded-xl border border-dashed border-border-light dark:border-border-dark px-4 py-8 text-center text-sm text-text-sub",
                              children: "No hay envios para mostrar.",
                            }),
                          }),
                        }),
                      ],
                    }),
                    publicShareType === "shipment" &&
                    !publicSelectedShipment &&
                    (publicClientShareData.receipts || []).length > 0 &&
                    c.jsxs("div", {
                      className:
                        "public-client-history-receipts rounded-2xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-900 px-4 py-3 space-y-2",
                      children: [
                        c.jsx("h3", {
                          className: "text-sm font-bold text-text-main dark:text-white",
                          children: "Tickets",
                        }),
                        c.jsx("div", {
                          className: "public-client-history-receipt-grid grid grid-cols-3 gap-2",
                          children: (publicClientShareData.receipts || []).map((o) =>
                            c.jsx(
                              "button",
                              {
                                type: "button",
                                onClick: () =>
                                  o.image &&
                                  (isPdfMediaUrl(resolveMediaUrl(o.image))
                                    ? window.open(
                                        resolveMediaUrl(o.image),
                                        "_blank",
                                        "noopener,noreferrer",
                                      )
                                    : setFullscreenImage(resolveMediaUrl(o.image))),
                                className:
                                  "overflow-hidden rounded-xl border border-border-light dark:border-border-dark bg-slate-50 dark:bg-slate-800 aspect-square",
                                children: o.image
                                  ? isPdfMediaUrl(resolveMediaUrl(o.image))
                                    ? c.jsx("div", {
                                        className:
                                          "w-full h-full flex items-center justify-center text-rose-500 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30",
                                        children: c.jsx("span", {
                                          className:
                                            "material-symbols-outlined text-[28px]",
                                          children: "picture_as_pdf",
                                        }),
                                      })
                                    : c.jsx("img", {
                                        src: resolveThumbUrl(o.image),
                                        "data-original": resolveMediaUrl(o.image),
                                        onError: fallbackToOriginalImage,
                                        className: "w-full h-full object-cover",
                                      })
                                  : c.jsx("div", {
                                      className:
                                        "w-full h-full flex items-center justify-center text-slate-400",
                                      children: c.jsx("span", {
                                        className:
                                          "material-symbols-outlined text-[20px]",
                                        children: "receipt_long",
                                      }),
                                    }),
                              },
                              `public-receipt-${o.id}`,
                            ),
                          ),
                        }),
                      ],
                    }),
                  ],
                }),
        ],
      }),
      publicShipmentEditorOverlay,
      publicShipmentProductPickerOverlay,
      ],
    });
}
