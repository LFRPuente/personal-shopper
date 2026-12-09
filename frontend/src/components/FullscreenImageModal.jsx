import { V, c, useDialogFocus } from '../utils.js';

const FullscreenImageModal = V.memo(function FullscreenImageModal({
  fullscreenImage,
  overlayBackdropClass,
  overlaySheetClass,
  dismissActiveOverlayRef,
  getFullscreenImageUrl,
  handleFullscreenImageCopy,
  setFullscreenImage,
}) {
  const dialogRef = V.useRef(null);
  const touchStartXRef = V.useRef(null);
  useDialogFocus(dialogRef);
  const gallery = fullscreenImage && Array.isArray(fullscreenImage.gallery) ? fullscreenImage.gallery : [];
  const galleryIndex = Math.min(Math.max(Number(fullscreenImage && fullscreenImage.index) || 0, 0), Math.max(gallery.length - 1, 0));
  const canBrowse = gallery.length > 1 && typeof setFullscreenImage === 'function';
  const showGalleryStep = V.useCallback(
    (step) => {
      if (!canBrowse) return;
      const nextIndex = (galleryIndex + step + gallery.length) % gallery.length;
      setFullscreenImage((current) => (current ? { ...current, ...gallery[nextIndex], index: nextIndex } : current));
    },
    [canBrowse, gallery, galleryIndex, setFullscreenImage],
  );
  V.useEffect(() => {
    if (!canBrowse) return undefined;
    const browseWithKeys = (event) => {
      if (event.key === 'ArrowLeft') showGalleryStep(-1);
      if (event.key === 'ArrowRight') showGalleryStep(1);
    };
    window.addEventListener('keydown', browseWithKeys);
    return () => window.removeEventListener('keydown', browseWithKeys);
  }, [canBrowse, showGalleryStep]);
  if (!fullscreenImage) return null;

  const isCopyable = typeof fullscreenImage === 'object' && fullscreenImage && fullscreenImage.copyOnClick;
  const imageTitle = typeof fullscreenImage === 'object' && fullscreenImage && fullscreenImage.title
    ? fullscreenImage.title
    : 'Imagen ampliada';

  return c.jsx("div", {
    className: overlayBackdropClass(
      "fixed inset-0 z-[130] bg-black/85 flex items-center justify-center p-3 sm:p-4 ui-backdrop",
      "fullscreen-image",
    ),
    onClick: () => dismissActiveOverlayRef.current(),
    children: c.jsxs("div", {
      ref: dialogRef,
      role: "dialog",
      "aria-modal": true,
      "aria-labelledby": "fullscreen-image-title",
      tabIndex: -1,
      className: overlaySheetClass(
        "relative flex max-h-[calc(100dvh-2rem)] max-w-[calc(100dvw-1.5rem)] flex-col items-center justify-center ui-sheet sm:max-w-[calc(100dvw-2rem)]",
        "fullscreen-image",
      ),
      onClick: (event) => event.stopPropagation(),
      children: [
        c.jsx("h2", {
          id: "fullscreen-image-title",
          className: "sr-only",
          children: imageTitle,
        }),
        c.jsxs("div", {
          className: "absolute -top-11 right-0 flex items-center gap-2",
          children: [
            c.jsx("a", {
              href: getFullscreenImageUrl(fullscreenImage),
              target: "_blank",
              rel: "noreferrer",
              className:
                "px-3 py-1.5 rounded-full bg-white text-gray-700 text-xs font-bold border border-gray-200 shadow hover:bg-gray-100",
              children: "Abrir enlace",
            }),
            c.jsx("button", {
              "data-dialog-initial-focus": true,
              "aria-label": "Cerrar imagen ampliada",
              onClick: () => dismissActiveOverlayRef.current(),
              className:
                "w-9 h-9 rounded-full bg-white text-gray-700 border border-gray-200 flex items-center justify-center shadow",
              children: c.jsx("span", {
                className: "material-symbols-outlined",
                children: "close",
              }),
            }),
          ],
        }),
        c.jsxs("div", {
          className: "relative min-w-0",
          onTouchStart: (event) => {
            touchStartXRef.current = event.touches && event.touches[0] ? event.touches[0].clientX : null;
          },
          onTouchEnd: (event) => {
            const startX = touchStartXRef.current;
            touchStartXRef.current = null;
            const endX = event.changedTouches && event.changedTouches[0] ? event.changedTouches[0].clientX : null;
            if (startX === null || endX === null || Math.abs(endX - startX) < 45) return;
            showGalleryStep(endX < startX ? 1 : -1);
          },
          children: [
            canBrowse &&
              c.jsxs("span", {
                className: "pointer-events-none absolute left-2 top-2 z-10 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white/90",
                children: [galleryIndex + 1, " / ", gallery.length],
              }),
            fullscreenImage.topLabel &&
              c.jsx("span", {
                className: "pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-semibold text-white/90",
                children: fullscreenImage.topLabel,
              }),
            fullscreenImage.cornerLabel &&
              c.jsx("span", {
                className: "pointer-events-none absolute right-2 top-2 z-10 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[12px] font-bold text-white",
                children: fullscreenImage.cornerLabel,
              }),
            canBrowse &&
              [
                { step: -1, icon: "chevron_left", label: "Imagen anterior", side: "left-2" },
                { step: 1, icon: "chevron_right", label: "Imagen siguiente", side: "right-2" },
              ].map((arrow) =>
                c.jsx(
                  "button",
                  {
                    type: "button",
                    "aria-label": arrow.label,
                    onClick: (event) => {
                      event.stopPropagation();
                      showGalleryStep(arrow.step);
                    },
                    className: `absolute ${arrow.side} top-1/2 z-10 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 text-white border border-white/25 flex items-center justify-center shadow-lg backdrop-blur-sm hover:bg-black/65`,
                    children: c.jsx("span", { className: "material-symbols-outlined text-[26px]", children: arrow.icon }),
                  },
                  arrow.icon,
                ),
              ),
            c.jsx("img", {
              key: getFullscreenImageUrl(fullscreenImage),
              src: getFullscreenImageUrl(fullscreenImage),
              alt: imageTitle,
              role: isCopyable ? 'button' : undefined,
              tabIndex: isCopyable ? 0 : undefined,
              "aria-label": isCopyable ? `${imageTitle}. Presiona Enter para copiarla.` : undefined,
              className: `block max-h-[calc(100dvh-5.5rem)] max-w-[calc(100dvw-1.5rem)] object-contain rounded-xl bg-black sm:max-w-[calc(100dvw-2rem)] ${typeof fullscreenImage == "object" && fullscreenImage && fullscreenImage.copyOnClick ? "cursor-copy" : ""}`,
              onClick: () => handleFullscreenImageCopy(),
              onKeyDown: (event) => {
                if (!isCopyable || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                handleFullscreenImageCopy();
              },
              onError: (event) => {
                event.currentTarget.style.display = "none";
              },
            }),
            typeof fullscreenImage == "object" &&
              fullscreenImage &&
              fullscreenImage.title &&
              c.jsxs("div", {
                className: "pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-slate-950/92 px-3 py-2 text-left text-white shadow-lg",
                children: [
                c.jsx("p", {
                    className: "truncate text-sm font-bold",
                    children: fullscreenImage.title,
                  }),
                  Array.isArray(fullscreenImage.details) &&
                    fullscreenImage.details.length > 0 &&
                    c.jsx("p", {
                      className: "mt-0.5 truncate text-xs font-medium text-slate-200",
                      children: fullscreenImage.details.join(" · "),
                    }),
                ],
              }),
          ],
        }),
        typeof fullscreenImage == "object" &&
          fullscreenImage &&
          fullscreenImage.copyOnClick &&
          c.jsx("p", {
            className: "mt-3 text-center text-xs font-medium text-white/80",
            children: "Toca la imagen para copiarla.",
          }),
      ],
    }),
  });
});

export default FullscreenImageModal;
