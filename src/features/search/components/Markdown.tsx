import { useUi } from "@shared/stores/ui"
import { memo } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import rehypeRaw from "rehype-raw"
import rehypeSanitize, { defaultSchema } from "rehype-sanitize"
import remarkGfm from "remark-gfm"

/**
 * カスタムサニタイズスキーマ（defaultSchema 拡張）。
 * <details>/<summary>・<center>・align・<img> バッジ・<sub>/<sup> 等は許可し、
 * <script>・<style>・イベントハンドラ属性・javascript: URL・生 <iframe> は除去する。
 */
const schema = {
  ...defaultSchema,
  clobberPrefix: "md-",
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "center",
    "u",
    "mark",
    "small",
    "abbr",
    "figure",
    "figcaption",
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "align"],
    img: [...(defaultSchema.attributes?.img ?? []), "width", "height", "align", "title"],
    a: [...(defaultSchema.attributes?.a ?? []), "dataEmbed"],
    details: ["open"],
    th: [...(defaultSchema.attributes?.th ?? []), "align", "colSpan", "rowSpan"],
    td: [...(defaultSchema.attributes?.td ?? []), "align", "colSpan", "rowSpan"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
    src: ["http", "https"],
  },
  strip: ["script", "style"],
}

interface HNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HNode[]
}

/** 安全な動画埋め込み（YouTube / Vimeo）は外部リンクカードへ変換し、それ以外の iframe は破棄する */
function rehypeEmbedCards() {
  return (tree: HNode) => {
    const walk = (node: HNode) => {
      if (!node.children) return
      node.children = node.children.map((c) => {
        if (c.type === "element" && c.tagName === "iframe") {
          const src = String(c.properties?.src ?? "")
          const m =
            /^https:\/\/(?:www\.)?(?:youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})|player\.vimeo\.com\/video\/(\d+))/.exec(
              src,
            )
          if (!m) return { type: "text", value: "" }
          return {
            type: "element",
            tagName: "a",
            properties: {
              href: m[1] ? `https://www.youtube.com/watch?v=${m[1]}` : `https://vimeo.com/${m[2]}`,
              dataEmbed: "video",
            },
            children: [
              { type: "text", value: m[1] ? "▶ YouTube で動画を見る" : "▶ Vimeo で動画を見る" },
            ],
          }
        }
        walk(c)
        return c
      })
    }
    walk(tree)
  }
}

const components: Components = {
  a: ({ node: _node, children, href, ...rest }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={(rest as Record<string, unknown>)["data-embed"] ? "embed-card" : undefined}
    >
      {children}
    </a>
  ),
  img: ({ node: _node, src, alt, width, height, title }) => (
    <img
      src={typeof src === "string" ? src : undefined}
      alt={alt ?? ""}
      title={title}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      className="cursor-zoom-in"
      onClick={(e) => {
        // リンク付きバッジはリンクを優先し、単体画像のみ拡大プレビューする
        if ((e.target as HTMLElement).closest("a") || typeof src !== "string") return
        useUi.getState().openLightbox([{ src, title: alt || undefined }])
      }}
    />
  ),
  table: ({ node: _node, children }) => (
    <div className="my-3 overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
}

/** Modrinth の body / changelog（GFM＋HTML 混在）を XSS 対策付きでレンダリングする */
function Markdown({ source }: { source: string }) {
  return (
    <div className="md-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeEmbedCards, [rehypeSanitize, schema]]}
        components={components}
      >
        {source}
      </ReactMarkdown>
    </div>
  )
}

export default memo(Markdown)
