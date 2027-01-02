import { useBackDismiss } from "@shared/hooks/useBackDismiss"
import { type LightboxImage, useUi } from "@shared/stores/ui"
import { springs } from "@shared/theme/motion"
import { IconButton } from "@shared/ui/Button"
import { LoadingIndicator } from "@shared/ui/Feedback"
import { motion } from "motion/react"
import { useCallback, useEffect, useRef, useState } from "react"

function useImageSrc(img: LightboxImage | undefined): string | null {
  const [src, setSrc] = useState<string | null>(img?.src ?? null)
  useEffect(() => {
    let url: string | null = null
    let alive = true
    setSrc(img?.src ?? null)
    if (img && !img.src && img.load) {
      void img.load().then((blob) => {
        if (!alive || !blob) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
    }
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url) // ObjectURL は非表示時に必ず解放する
    }
  }, [img])
  return src
}

/** 共通フルスクリーン・ライトボックス（左右スワイプ・ピンチ／ダブルタップズーム・キャプション） */
export default function Lightbox() {
  const state = useUi((s) => s.lightbox)
  const close = useUi((s) => s.closeLightbox)
  const [index, setIndex] = useState(state?.index ?? 0)
  const [t, setT] = useState({ scale: 1, x: 0, y: 0 })
  const [dragX, setDragX] = useState(0)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    dist: number
    scale: number
    x: number
    y: number
    sx: number
    sy: number
    moved: boolean
  } | null>(null)
  const lastTap = useRef(0)
  const images = state?.images ?? []
  const img = images[index]
  const src = useImageSrc(img)
  useBackDismiss(!!state, close)

  useEffect(() => {
    setIndex(state?.index ?? 0)
  }, [state])
  useEffect(() => {
    setT({ scale: 1, x: 0, y: 0 })
    setDragX(0)
  }, [index])

  const go = useCallback(
    (d: number) => {
      setIndex((i) => Math.min(images.length - 1, Math.max(0, i + d)))
    },
    [images.length],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1)
      if (e.key === "ArrowRight") go(1)
      if (e.key === "Escape") close()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go, close])

  if (!state || !img) return null

  const onDown = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()]
    gesture.current = {
      dist: pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0,
      scale: t.scale,
      x: t.x,
      y: t.y,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
    }
  }
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()]
    const g = gesture.current
    if (pts.length >= 2 && g.dist > 0) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      setT((p) => ({ ...p, scale: Math.min(6, Math.max(1, g.scale * (dist / g.dist))) }))
      g.moved = true
      return
    }
    const dx = e.clientX - g.sx
    const dy = e.clientY - g.sy
    if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true
    if (t.scale > 1.02) setT((p) => ({ ...p, x: g.x + dx, y: g.y + dy }))
    else setDragX(dx)
  }
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (pointers.current.size > 0) {
      const p = [...pointers.current.values()][0]
      gesture.current = { dist: 0, scale: t.scale, x: t.x, y: t.y, sx: p.x, sy: p.y, moved: true }
      return
    }
    gesture.current = null
    if (!g) return
    if (t.scale <= 1.02) {
      if (dragX < -70) go(1)
      else if (dragX > 70) go(-1)
      setDragX(0)
      if (t.scale !== 1) setT({ scale: 1, x: 0, y: 0 })
    }
    if (!g.moved) {
      const now = Date.now()
      if (now - lastTap.current < 300) {
        // ダブルタップ: 等倍 ⇄ 2.5 倍（タップ位置を中心に拡大）
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
        setT((p) =>
          p.scale > 1.02
            ? { scale: 1, x: 0, y: 0 }
            : {
                scale: 2.5,
                x: (rect.width / 2 - (e.clientX - rect.left)) * 1.5,
                y: (rect.height / 2 - (e.clientY - rect.top)) * 1.5,
              },
        )
        lastTap.current = 0
      } else lastTap.current = now
    }
  }

  return (
    <motion.div
      className="pointer-events-auto absolute inset-0 z-[70] flex flex-col bg-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={springs.effects.default}
      role="dialog"
      aria-modal
      aria-label="画像プレビュー"
    >
      <div className="safe-t absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-scrim/80 to-transparent px-1 pb-6 text-inverse-on-surface">
        <IconButton
          icon="close"
          label="閉じる"
          onClick={close}
          className="text-surface-bright"
          style={{ color: "white" }}
        />
        <span className="pr-4 type-label-lg" style={{ color: "white" }}>
          {index + 1} / {images.length}
        </span>
      </div>
      <div
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={(e) =>
          setT((p) => ({
            ...p,
            scale: Math.min(6, Math.max(1, p.scale * (e.deltaY < 0 ? 1.15 : 0.87))),
            ...(p.scale * (e.deltaY < 0 ? 1.15 : 0.87) <= 1 ? { x: 0, y: 0 } : {}),
          }))
        }
      >
        <motion.div
          className="grid h-full w-full place-items-center"
          animate={{ x: t.scale > 1.02 ? t.x : dragX, y: t.scale > 1.02 ? t.y : 0, scale: t.scale }}
          transition={gesture.current ? { duration: 0 } : springs.spatial.default}
        >
          {src ? (
            <img
              key={src}
              src={src}
              alt={img.title ?? ""}
              draggable={false}
              decoding="async"
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <LoadingIndicator className="text-primary" />
          )}
        </motion.div>
      </div>
      {images.length > 1 && (
        <div className="pointer-events-none absolute inset-y-0 left-0 right-0 hidden items-center justify-between px-2 sm:flex">
          <IconButton
            icon="chevron_left"
            label="前へ"
            variant="tonal"
            className="pointer-events-auto"
            disabled={index === 0}
            onClick={() => go(-1)}
          />
          <IconButton
            icon="chevron_right"
            label="次へ"
            variant="tonal"
            className="pointer-events-auto"
            disabled={index === images.length - 1}
            onClick={() => go(1)}
          />
        </div>
      )}
      {(img.title || img.caption) && (
        <div
          className="safe-b absolute inset-x-0 bottom-0 bg-gradient-to-t from-scrim/90 to-transparent px-5 pt-10"
          style={{ color: "white" }}
        >
          <div className="pb-4">
            {img.title && <p className="type-title emphasized">{img.title}</p>}
            {img.caption && <p className="type-body opacity-80">{img.caption}</p>}
          </div>
        </div>
      )}
    </motion.div>
  )
}
