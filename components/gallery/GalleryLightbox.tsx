"use client";

/**
 * "Bizden Kareler" tam ekran fotoğraf görüntüleyici.
 *
 * Proje galerilerindeki components/projects/Lightbox.tsx BİLEREK
 * değiştirilmedi (mevcut proje sayfalarının davranışını korumak için).
 * Bu bileşen aynı görsel dili (ink zemin, ince çerçeveli kare butonlar,
 * 01 / 12 sayaç) kullanır ve ek olarak şunları sağlar:
 *  - yakınlaştırma / uzaklaştırma (butonlar, tekerlek, çift tık/dokunma, iki parmak)
 *  - yakınlaştırılmış fotoğrafta sürükleyerek kaydırma
 *  - yakınlaştırılmamışken yatay kaydırma (swipe) ile önceki/sonraki
 *  - klavye: ← → gezinme, Esc kapatma, + / − / 0 yakınlaştırma
 *  - odak tuzağı, açılışta kapat butonuna odak, kapanışta küçük resme dönüş
 *  - arka plan kaydırma kilidi, prefers-reduced-motion desteği
 *  - yakınlaştırma arttıkça daha yüksek çözünürlüklü kaynak (srcset + sizes)
 * Yalnızca açık olan fotoğraf yüklenir; tüm yüksek çözünürlüklü görseller
 * baştan indirilmez.
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from "lucide-react";
import { photoSources } from "./photo-src";
import type { GalleryPhoto } from "@/types";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.5;
const DOUBLE_TAP_ZOOM = 2.5;
const SWIPE_THRESHOLD = 50;

interface GalleryLightboxProps {
  photos: GalleryPhoto[];
  index: number | null;
  label: string;
  onNavigate: (index: number) => void;
  /** Kapanışta en son görüntülenen fotoğrafın sırasıyla çağrılır (odak iadesi için). */
  onClose: (lastIndex: number) => void;
}

type Gesture =
  | { type: "swipe"; startX: number; startY: number; moved: boolean }
  | { type: "pan"; startX: number; startY: number; originX: number; originY: number }
  | { type: "pinch"; startDistance: number; startZoom: number };

const subscribeNoop = () => () => {};
const useIsClient = () => useSyncExternalStore(subscribeNoop, () => true, () => false);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const iconButton =
  "flex h-10 w-10 items-center justify-center border border-ink-line-strong text-on-ink transition-colors hover:border-on-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-ink-line-strong";

export default function GalleryLightbox({ photos, index, label, onNavigate, onClose }: GalleryLightboxProps) {
  const isClient = useIsClient();
  const reduceMotion = useReducedMotion();
  const open = index !== null && index >= 0 && index < photos.length;
  const photo = open ? photos[index] : null;
  const count = photos.length;
  const captionId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [viewedIndex, setViewedIndex] = useState(index);
  const [interacting, setInteracting] = useState(false);

  // Fotoğraf değiştiğinde yakınlaştırmayı sıfırla (render sırasında, effect'siz).
  if (viewedIndex !== index) {
    setViewedIndex(index);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }

  const zoomRef = useRef(zoom);
  const offsetRef = useRef(offset);
  useEffect(() => {
    zoomRef.current = zoom;
    offsetRef.current = offset;
  }, [zoom, offset]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef(0);

  /** Fotoğrafın sahneye "contain" ile sığdırılmış (zoom=1) boyutu. */
  const containedSize = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !photo) return { width: 0, height: 0, stageWidth: 0, stageHeight: 0 };
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    const scale = Math.min(stageWidth / photo.width, stageHeight / photo.height);
    return { width: photo.width * scale, height: photo.height * scale, stageWidth, stageHeight };
  }, [photo]);

  const clampOffset = useCallback(
    (next: { x: number; y: number }, nextZoom: number) => {
      const { width, height, stageWidth, stageHeight } = containedSize();
      const maxX = Math.max(0, (width * nextZoom - stageWidth) / 2);
      const maxY = Math.max(0, (height * nextZoom - stageHeight) / 2);
      return { x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) };
    },
    [containedSize],
  );

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const z = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      setZoom(z);
      setOffset((current) => (z <= MIN_ZOOM ? { x: 0, y: 0 } : clampOffset(current, z)));
    },
    [clampOffset],
  );

  const goNext = useCallback(() => {
    if (index === null || count < 2) return;
    onNavigate((index + 1) % count);
  }, [index, count, onNavigate]);

  const goPrev = useCallback(() => {
    if (index === null || count < 2) return;
    onNavigate((index - 1 + count) % count);
  }, [index, count, onNavigate]);

  const close = useCallback(() => {
    if (index !== null) onClose(index);
  }, [index, onClose]);

  // Arka plan kaydırma kilidi + açılışta odak.
  useEffect(() => {
    if (!open) return;
    const { body, documentElement } = document;
    const previousOverflow = body.style.overflow;
    const previousPadding = body.style.paddingRight;
    const scrollbar = window.innerWidth - documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    closeButtonRef.current?.focus();
    return () => {
      body.style.overflow = previousOverflow;
      body.style.paddingRight = previousPadding;
    };
  }, [open]);

  // Klavye: gezinme, kapatma, yakınlaştırma ve odak tuzağı.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      switch (event.key) {
        case "Escape":
          event.preventDefault();
          close();
          return;
        case "ArrowRight":
          event.preventDefault();
          goNext();
          return;
        case "ArrowLeft":
          event.preventDefault();
          goPrev();
          return;
        case "+":
        case "=":
          event.preventDefault();
          applyZoom(zoomRef.current * ZOOM_STEP);
          return;
        case "-":
        case "_":
          event.preventDefault();
          applyZoom(zoomRef.current / ZOOM_STEP);
          return;
        case "0":
          event.preventDefault();
          applyZoom(1);
          return;
        case "Tab": {
          const dialog = dialogRef.current;
          if (!dialog) return;
          const focusable = Array.from(
            dialog.querySelectorAll<HTMLElement>("button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])"),
          );
          if (!focusable.length) return;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
          return;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close, goNext, goPrev, applyZoom]);

  // Fare tekerleği ile yakınlaştırma (pasif olmayan dinleyici gerekir).
  useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyZoom(zoomRef.current * factor);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [open, applyZoom, photo?.id]);

  const distance = () => {
    const [a, b] = Array.from(pointers.current.values());
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const startSingleGesture = (x: number, y: number) => {
    gesture.current =
      zoomRef.current > MIN_ZOOM
        ? { type: "pan", startX: x, startY: y, originX: offsetRef.current.x, originY: offsetRef.current.y }
        : { type: "swipe", startX: x, startY: y, moved: false };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Bazı tarayıcılarda (ör. iptal edilmiş dokunuşlar) yakalama başarısız olabilir; hareket yine izlenir.
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setInteracting(true);
    if (pointers.current.size === 2) {
      gesture.current = { type: "pinch", startDistance: distance(), startZoom: zoomRef.current };
    } else if (pointers.current.size === 1) {
      startSingleGesture(event.clientX, event.clientY);
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = gesture.current;
    if (!current) return;
    if (current.type === "pinch") {
      const d = distance();
      if (current.startDistance > 0 && d > 0) applyZoom(current.startZoom * (d / current.startDistance));
    } else if (current.type === "pan") {
      const next = {
        x: current.originX + (event.clientX - current.startX),
        y: current.originY + (event.clientY - current.startY),
      };
      setOffset(clampOffset(next, zoomRef.current));
    } else if (Math.abs(event.clientX - current.startX) > 8 || Math.abs(event.clientY - current.startY) > 8) {
      current.moved = true;
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const current = gesture.current;
    pointers.current.delete(event.pointerId);

    let isTap = false;
    if (current?.type === "swipe") {
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) goNext();
        else goPrev();
      } else {
        isTap = !current.moved;
      }
    } else if (current?.type === "pan") {
      // Yakınlaştırılmışken hareketsiz dokunuş da bir "tap" sayılır (çift dokunma ile sıfırlama için).
      isTap = Math.abs(event.clientX - current.startX) < 8 && Math.abs(event.clientY - current.startY) < 8;
    }

    if (isTap && event.pointerType !== "mouse" && pointers.current.size === 0) {
      // Çift dokunma ile yakınlaştır / sıfırla (fare için onDoubleClick kullanılır).
      const now = Date.now();
      if (now - lastTap.current < 300) {
        applyZoom(zoomRef.current > MIN_ZOOM ? 1 : DOUBLE_TAP_ZOOM);
        lastTap.current = 0;
      } else {
        lastTap.current = now;
      }
    }

    const remaining = Array.from(pointers.current.values());
    if (remaining.length === 1) startSingleGesture(remaining[0].x, remaining[0].y);
    else if (remaining.length === 0) {
      gesture.current = null;
      setInteracting(false);
    }
  };

  if (!isClient) return null;

  const sources = photo ? photoSources(photo, "lightbox") : null;
  const zoomed = zoom > MIN_ZOOM;
  const hasCaption = Boolean(photo?.title || photo?.description);

  return createPortal(
    <AnimatePresence>
      {open && photo && sources && (
        <motion.div
          ref={dialogRef}
          key="gallery-lightbox"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-100 flex flex-col bg-ink/97 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={label}
          aria-describedby={hasCaption ? captionId : undefined}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-5">
            <span className="text-sm tracking-widest text-on-ink-soft tabular-nums" aria-live="polite" aria-atomic="true">
              <span className="sr-only">Fotoğraf </span>
              {String(index! + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyZoom(zoom / ZOOM_STEP)}
                disabled={!zoomed}
                aria-label="Uzaklaştır"
                className={iconButton}
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => applyZoom(zoom * ZOOM_STEP)}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Yakınlaştır"
                className={iconButton}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => applyZoom(1)}
                disabled={!zoomed}
                aria-label="Yakınlaştırmayı sıfırla"
                className={`${iconButton} hidden sm:flex`}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={close}
                aria-label="Görüntüleyiciyi kapat"
                className={`${iconButton} ml-1 sm:ml-3`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-20">
            {count > 1 && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Önceki fotoğraf"
                className={`${iconButton} absolute top-1/2 left-2 z-10 h-11 w-11 -translate-y-1/2 bg-ink/60 sm:left-6`}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}

            <div
              ref={stageRef}
              className={`relative h-full w-full overflow-hidden select-none ${zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
              style={{ touchAction: "none" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={() => applyZoom(zoomed ? 1 : DOUBLE_TAP_ZOOM)}
            >
              <motion.div
                key={photo.id}
                className="absolute inset-0"
                initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                {loadedId !== photo.id && (
                  <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                    <span className="h-8 w-8 animate-spin rounded-full border-2 border-ink-line-strong border-t-on-ink motion-reduce:animate-none" />
                  </span>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element -- statik export: boyutlandırma Sanity CDN srcset ile yapılır */}
                <img
                  src={sources.src}
                  srcSet={sources.srcSet}
                  // Yakınlaştırma arttıkça tarayıcı srcset'ten daha büyük aday seçer.
                  sizes={sources.srcSet ? `${Math.min(4, Math.ceil(zoom)) * 100}vw` : undefined}
                  alt={photo.alt}
                  width={photo.width}
                  height={photo.height}
                  draggable={false}
                  decoding="async"
                  onLoad={() => setLoadedId(photo.id)}
                  onError={() => setLoadedId(photo.id)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                  style={{
                    transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
                    transition: interacting || reduceMotion ? "none" : "transform 0.2s ease-out",
                    opacity: loadedId === photo.id ? 1 : 0,
                  }}
                />
              </motion.div>
            </div>

            {count > 1 && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Sonraki fotoğraf"
                className={`${iconButton} absolute top-1/2 right-2 z-10 h-11 w-11 -translate-y-1/2 bg-ink/60 sm:right-6`}
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="min-h-6 px-5 pt-3 pb-5 text-center sm:px-8 sm:pb-7">
            {hasCaption ? (
              <div id={captionId} className="mx-auto max-w-2xl">
                {photo.title && <p className="text-sm font-semibold tracking-wide text-on-ink sm:text-base">{photo.title}</p>}
                {photo.description && (
                  <p className="mt-1.5 text-xs leading-relaxed text-on-ink-soft sm:text-sm">{photo.description}</p>
                )}
              </div>
            ) : null}
            <p className="sr-only">
              Gezinmek için sol ve sağ ok tuşlarını, yakınlaştırmak için artı ve eksi tuşlarını, kapatmak için Esc tuşunu kullanın.
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
