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
  const imageUrl = fullscreenImage ? getFullscreenImageUrl(fullscreenImage) : '';
  // Info bubbles stay hidden until the photo is on screen, so they never float over an empty box.
  const [imageState, setImageState] = V.useState({ url: '', status: 'loading' });
  const imageStatus = imageState.url === imageUrl ? imageState.status : 'loading';
  const markImage = V.useCallback((status) => setImageState({ url: imageUrl, status }), [imageUrl]);
  const imageReady = imageStatus === 'loaded';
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

  const closeViewer = () => dismissActiveOverlayRef.current();
  const roundOnImage = "rounded-full bg-black/55 text-white";

  return c.jsxs("div", {
    className: overlayBackdropClass(
      "fixed inset-0 z-[130] bg-black/85 flex items-center justify-center p-3 sm:px-16 sm:py-4 ui-backdrop",
      "fullscreen-image",
    ),
    onClick: closeViewer,
    children: [
      c.jsx("div", {
        ref: dialogRef,
        role: "dialog",
        "aria-modal": true,
        "aria-labelledby": "fullscreen-image-title",
        tabIndex: -1,
        className: overlaySheetClass(
          "relative flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100dvw-1.5rem)] flex-col items-center justify-center ui-sheet sm:max-w-[calc(100dvw-8rem)]",
          "fullscreen-image",
        ),
        onClick: (event) => event.stopPropagation(),
        children: c.jsxs("div", {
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
            c.jsx("h2", {
              id: "fullscreen-image-title",
              className: "sr-only",
              children: imageTitle,
            }),
            imageStatus !== 'loaded' &&
              c.jsx("div", {
                className: "flex h-[60dvh] w-[min(85dvw,420px)] items-center justify-center rounded-xl bg-black/40",
                children: imageStatus === 'error'
                  ? c.jsx("p", { className: "px-4 text-center text-sm text-white/80", children: "No se pudo cargar la imagen" })
                  : c.jsx("span", {
                      role: "status",
                      "aria-label": "Cargando imagen",
                      className: "material-symbols-outlined animate-spin text-[34px] text-white/80",
                      children: "progress_activity",
                    }),
              }),
            imageReady && canBrowse &&
              c.jsxs("span", {
                className: `pointer-events-none absolute left-2 top-2 z-10 ${roundOnImage} px-2 py-0.5 text-[11px] font-semibold`,
                children: [galleryIndex + 1, " / ", gallery.length],
              }),
            c.jsxs("div", {
              className: "absolute right-2 top-2 z-20 flex items-center gap-1.5",
              children: [
                imageReady && fullscreenImage.cornerLabel &&
                  c.jsx("span", {
                    className: `pointer-events-none whitespace-nowrap ${roundOnImage} px-2.5 py-0.5 text-[12px] font-bold`,
                    children: fullscreenImage.cornerLabel,
                  }),
                c.jsx("button", {
                  type: "button",
                  "data-dialog-initial-focus": true,
                  "aria-label": "Cerrar imagen ampliada (Esc)",
                  title: "Cerrar (Esc)",
                  onClick: (event) => {
                    event.stopPropagation();
                    closeViewer();
                  },
                  className: `w-7 h-7 ${roundOnImage} border border-white/30 flex items-center justify-center shadow hover:bg-black/75`,
                  children: c.jsx("span", {
                    className: "material-symbols-outlined text-[18px]",
                    children: "close",
                  }),
                }),
              ],
            }),
            c.jsx("img", {
              key: imageUrl,
              src: imageUrl,
              ref: (node) => {
                if (node && node.complete && node.naturalWidth > 0 && imageStatus !== 'loaded') markImage('loaded');
              },
              onLoad: () => markImage('loaded'),
              alt: imageTitle,
              role: isCopyable ? 'button' : undefined,
              tabIndex: isCopyable ? 0 : undefined,
              "aria-label": isCopyable ? `${imageTitle}. Presiona Enter para copiarla.` : undefined,
              className: `block max-h-[calc(100dvh-1.5rem)] max-w-[calc(100dvw-1.5rem)] object-contain rounded-xl bg-black sm:max-w-[calc(100dvw-8rem)] ${isCopyable ? "cursor-copy" : ""} ${imageReady ? "" : "pointer-events-none absolute h-px w-px opacity-0"}`,
              onClick: () => handleFullscreenImageCopy(),
              onKeyDown: (event) => {
                if (!isCopyable || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                handleFullscreenImageCopy();
              },
              onError: (event) => {
                event.currentTarget.style.display = "none";
                markImage('error');
              },
            }),
            imageReady &&
              typeof fullscreenImage == "object" &&
              fullscreenImage &&
              fullscreenImage.title &&
              c.jsxs("div", {
                className: "pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-slate-950/92 px-3 py-2 text-left text-white shadow-lg",
                children: [
                  c.jsxs("div", {
                    className: "flex items-baseline justify-between gap-3",
                    children: [
                      c.jsx("p", {
                        className: "min-w-0 truncate text-sm font-bold",
                        children: fullscreenImage.title,
                      }),
                      fullscreenImage.dateLabel &&
                        c.jsx("p", {
                          className: "shrink-0 whitespace-nowrap text-sm font-bold",
                          children: fullscreenImage.dateLabel,
                        }),
                    ],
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
      }),
      // Arrows sit at the sides of the screen, outside the photo.
      canBrowse &&
        [
          { step: -1, icon: "chevron_left", label: "Imagen anterior", side: "left-1 sm:left-4" },
          { step: 1, icon: "chevron_right", label: "Imagen siguiente", side: "right-1 sm:right-4" },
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
              className: `absolute ${arrow.side} top-1/2 z-[131] -translate-y-1/2 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/15 text-white border border-white/30 flex items-center justify-center shadow-lg backdrop-blur-sm hover:bg-white/30`,
              children: c.jsx("span", { className: "material-symbols-outlined text-[28px]", children: arrow.icon }),
            },
            arrow.icon,
          ),
        ),
    ],
  });
});

export default FullscreenImageModal;
