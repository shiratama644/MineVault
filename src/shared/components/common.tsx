import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import type { ManualDownload, VfsNode } from "@shared/types"
import { Button } from "@shared/ui/Button"
import { EmptyState } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { type ReactNode, useEffect, useRef, useState } from "react"

/** 画面内に入ったときだけ Blob を読み込み、ObjectURL はアンマウント時に必ず解放する */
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

export function NeedInstance({ children }: { children?: ReactNode }) {
  const setTab = useUi((s) => s.setTab)
  return (
    <EmptyState
      icon="deployed_code"
      title="インスタンスが開かれていません"
      action={
        <Button icon="folder_open" onClick={() => setTab("instance")}>
          インスタンスを開く
        </Button>
      }
    >
      {children ??
        "「インスタンス」タブで .minecraft フォルダのマウント、または ZIP / .mrpack のインポートを行ってください。"}
    </EmptyState>
  )
}

/** CORS 等で自動取得できなかったファイルの「手動取得が必要」リスト */
export function ManualDownloadList({ items }: { items: ManualDownload[] }) {
  if (!items.length) return null
  return (
    <div className="rounded-lg bg-warning-container p-3 text-on-warning-container">
      <p className="type-title emphasized">手動取得が必要（{items.length} 件）</p>
      <ul className="mt-2 flex flex-col gap-3">
        {items.map((m) => (
          <li key={m.path} className="type-body">
            <p className="font-semibold">{m.path}</p>
            <p>{m.reason}</p>
            <a
              href={m.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 items-center gap-1 break-all underline"
            >
              <Icon name="open_in_new" size={18} />
              {m.url}
            </a>
            {m.sha512 && (
              <p className="break-all font-mono text-[11px] opacity-80">期待 SHA-512: {m.sha512}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    input.multiple = multiple
    input.style.display = "none"
    document.body.appendChild(input)
    input.onchange = () => {
      resolve([...(input.files ?? [])])
      input.remove()
    }
    input.addEventListener("cancel", () => {
      resolve([])
      input.remove()
    })
    input.click()
  })
}
