import type { ManualDownload } from "@shared/types"
import { Icon } from "@shared/ui/Icon"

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
