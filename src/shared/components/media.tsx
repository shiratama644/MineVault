import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import type { VfsNode } from "@shared/types"
import { Icon } from "@shared/ui/Icon"
import { useEffect, useRef, useState } from "react"

export function useLazyObjectUrl(load: (() => Promise<Blob | null>) | null, key: string) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    const el = ref.current
    if (!el || !loadRef.current) return
    let created: string | null = null
    let alive = true
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || created) return
        io.disconnect()
        void loadRef.current?.().then((blob) => {
          if (!alive || !blob) return
          created = URL.createObjectURL(blob)
          setUrl(created)
        })
      },
      { rootMargin: "200px" },
    )
    io.observe(el)
    return () => {
      alive = false
      io.disconnect()
      if (created) URL.revokeObjectURL(created)
      setUrl(null)
    }
  }, [key])
  return { ref, url }
}

export function LocalImage({
  load,
  cacheKey,
  alt,
  className,
  fallbackIcon = "image",
  fit = "cover",
}: {
  load: () => Promise<Blob | null>
  cacheKey: string
  alt: string
  className?: string
  fallbackIcon?: string
  fit?: "cover" | "contain"
}) {
  const { ref, url } = useLazyObjectUrl(load, cacheKey)
  return (
    <div
      ref={ref}
      className={cn(
        "grid place-items-center overflow-hidden bg-surface-container-highest text-on-surface-variant",
        className,
      )}
    >
      {url ? (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn("h-full w-full", fit === "cover" ? "object-cover" : "object-contain")}
          style={{ imageRendering: "auto" }}
        />
      ) : (
        <Icon name={fallbackIcon} />
      )}
    </div>
  )
}

const CAT_ICON = {
  mods: "extension",
  resourcepacks: "texture",
  shaderpacks: "wand_stars",
  datapacks: "dataset",
} as const

/** コンテンツのアイコン（Modrinth アイコン → ローカル抽出アイコン → 種別アイコン） */
export function ContentIcon({ node, size = 48 }: { node: VfsNode; size?: number }) {
  const session = useInstance((s) => s.session)
  const cls = "aspect-square shrink-0 rounded-md"
  if (node.modrinth?.iconUrl) {
    return (
      <img
        src={node.modrinth.iconUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className={cn(cls, "bg-surface-container-highest object-cover")}
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <div style={{ width: size, height: size }} className="shrink-0">
      <LocalImage
        load={() => session?.localIcon(node.path) ?? Promise.resolve(null)}
        cacheKey={`${node.path}|${node.fingerprint.lastModified}`}
        alt=""
        className={cn(cls, "h-full w-full")}
        fallbackIcon={CAT_ICON[node.category ?? "mods"]}
      />
    </div>
  )
}

export function RemoteIcon({
  url,
  size = 48,
  className,
}: {
  url?: string | null
  size?: number
  className?: string
}) {
  return url ? (
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={cn(
        "aspect-square shrink-0 rounded-md bg-surface-container-highest object-cover",
        className,
      )}
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      className={cn(
        "grid aspect-square shrink-0 place-items-center rounded-md bg-surface-container-highest text-on-surface-variant",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Icon name="extension" />
    </span>
  )
}
