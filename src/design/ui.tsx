import { type HTMLMotionProps, motion } from "motion/react"
import { type ReactNode, useId } from "react"
import { cn } from "@/design/cn"
import { Icon } from "@/design/Icon"
import { springs } from "@/design/motion"

/** M3 ステートレイヤー（hover / pressed）とフォーカスリング */
export const stateLayer =
  "relative isolate before:content-[''] before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:bg-current before:opacity-0 before:transition-opacity before:pointer-events-none hover:before:opacity-[0.08] active:before:opacity-[0.14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

type Variant = "filled" | "tonal" | "outlined" | "text" | "elevated" | "danger"
const VARIANT: Record<Variant, string> = {
  filled: "bg-primary text-on-primary",
  tonal: "bg-secondary-container text-on-secondary-container",
  outlined: "border border-outline text-primary",
  text: "text-primary",
  elevated: "bg-surface-container-high text-primary shadow-md shadow-scrim/30",
  danger: "bg-error-container text-on-error-container",
}

type BtnBase = Omit<HTMLMotionProps<"button">, "children"> & { children?: ReactNode }

export interface ButtonProps extends BtnBase {
  variant?: Variant
  size?: "sm" | "md" | "lg"
  icon?: string
  trailingIcon?: string
  loading?: boolean
  /** 選択状態では角丸がスクエア寄りへモーフする（Expressive Shape Morph） */
  selected?: boolean
  block?: boolean
}

export function Button({
  variant = "filled",
  size = "md",
  icon,
  trailingIcon,
  loading,
  selected,
  block,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const h = size === "lg" ? 56 : size === "sm" ? 40 : 48
  const off = disabled || loading
  return (
    <motion.button
      type="button"
      disabled={off}
      initial={false}
      animate={{ borderRadius: selected ? 14 : h / 2 }}
      whileTap={off ? undefined : { scale: 0.97, borderRadius: size === "lg" ? 18 : 12 }}
      transition={springs.spatial.fast}
      className={cn(
        stateLayer,
        "inline-flex min-w-12 shrink-0 select-none items-center justify-center gap-2 type-label-lg emphasized disabled:pointer-events-none disabled:opacity-40",
        size === "lg"
          ? "h-14 px-7 type-title"
          : size === "sm"
            ? "h-10 px-4 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
            : "h-12 px-5",
        block && "w-full",
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <LoadingIndicator size={20} />
      ) : icon ? (
        <Icon name={icon} size={20} filled={selected} />
      ) : null}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={20} />}
    </motion.button>
  )
}

export interface IconButtonProps extends BtnBase {
  icon: string
  label: string
  variant?: "standard" | "filled" | "tonal" | "outlined"
  selected?: boolean
  badge?: number | boolean
  size?: number
}

export function IconButton({
  icon,
  label,
  variant = "standard",
  selected,
  badge,
  size = 24,
  className,
  disabled,
  ...rest
}: IconButtonProps) {
  const style =
    variant === "filled"
      ? "bg-primary text-on-primary"
      : variant === "tonal"
        ? selected
          ? "bg-secondary text-on-secondary"
          : "bg-secondary-container text-on-secondary-container"
        : variant === "outlined"
          ? "border border-outline-variant text-on-surface-variant"
          : selected
            ? "text-primary"
            : "text-on-surface-variant"
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={selected}
      disabled={disabled}
      initial={false}
      animate={{ borderRadius: selected ? 14 : 24 }}
      whileTap={disabled ? undefined : { scale: 0.9, borderRadius: 12 }}
      transition={springs.spatial.fast}
      className={cn(
        stateLayer,
        "grid h-12 w-12 shrink-0 place-items-center disabled:pointer-events-none disabled:opacity-40",
        style,
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size} filled={selected} />
      {badge !== undefined && badge !== false && badge !== 0 && (
        <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-error px-1 text-[10px] font-bold leading-4 text-on-error">
          {badge === true ? "" : badge > 99 ? "99+" : badge}
        </span>
      )}
    </motion.button>
  )
}

export function Fab({
  icon,
  label,
  onClick,
  className,
}: {
  icon: string
  label: string
  onClick: () => void
  className?: string
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={false}
      animate={{ borderRadius: 20 }}
      whileTap={{ scale: 0.95, borderRadius: 28 }}
      transition={springs.spatial.fast}
      className={cn(
        stateLayer,
        "inline-flex h-14 items-center gap-3 bg-primary-container px-5 type-label-lg emphasized text-on-primary-container shadow-lg shadow-scrim/40",
        className,
      )}
    >
      <Icon name={icon} />
      {label}
    </motion.button>
  )
}

/** フィルター／アシストチップ（見た目 32px・タップ領域 48px、選択時に pill へモーフ） */
export function Chip({
  label,
  selected,
  icon,
  onClick,
  trailingIcon,
  tone,
  className,
  disabled,
}: {
  label: ReactNode
  selected?: boolean
  icon?: string
  trailingIcon?: string
  onClick?: () => void
  tone?: "default" | "primary"
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "group inline-flex h-12 shrink-0 select-none items-center disabled:opacity-40",
        className,
      )}
    >
      <motion.span
        initial={false}
        animate={{ borderRadius: selected ? 16 : 8 }}
        transition={springs.spatial.fast}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 border px-3 type-label-lg transition-colors group-active:brightness-125",
          selected
            ? "border-transparent bg-secondary-container text-on-secondary-container"
            : tone === "primary"
              ? "border-transparent bg-primary-container text-on-primary-container"
              : "border-outline-variant text-on-surface-variant",
        )}
      >
        {selected ? <Icon name="check" size={18} /> : icon ? <Icon name={icon} size={18} /> : null}
        {label}
        {trailingIcon && <Icon name={trailingIcon} size={18} />}
      </motion.span>
    </button>
  )
}

/** Switch（トラック角丸とハンドルサイズが状態に応じてモーフ） */
export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className="group grid h-12 w-[60px] shrink-0 place-items-center disabled:opacity-40"
    >
      <motion.span
        initial={false}
        animate={{ borderRadius: checked ? 12 : 16 }}
        transition={springs.spatial.fast}
        className={cn(
          "relative block h-8 w-[52px] border-2 transition-colors",
          checked ? "border-primary bg-primary" : "border-outline bg-surface-container-highest",
        )}
      >
        <motion.span
          initial={false}
          animate={{
            x: checked ? 22 : 6,
            width: checked ? 24 : 16,
            height: checked ? 24 : 16,
            borderRadius: checked ? 8 : 10,
          }}
          whileTap={{ scale: 1.15 }}
          transition={springs.spatial.fast}
          className={cn(
            "absolute left-0 top-1/2 grid place-items-center",
            checked ? "bg-on-primary text-primary" : "bg-outline",
          )}
          style={{ y: "-50%" }}
        >
          {checked && <Icon name="check" size={16} />}
        </motion.span>
      </motion.span>
    </button>
  )
}

export function TextField({
  label,
  value,
  onChange,
  icon,
  trailing,
  type = "text",
  placeholder,
  mono,
  error,
  hint,
  className,
  inputMode,
  onEnter,
  autoFocus,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  icon?: string
  trailing?: ReactNode
  type?: string
  placeholder?: string
  mono?: boolean
  error?: string | null
  hint?: string
  className?: string
  inputMode?: "text" | "numeric" | "decimal" | "url" | "search"
  onEnter?: () => void
  autoFocus?: boolean
}) {
  const id = useId()
  return (
    <div className={cn("block", className)}>
      {label && (
        <label htmlFor={id} className="mb-1 block px-1 type-label text-on-surface-variant">
          {label}
        </label>
      )}
      <div
        className={cn(
          "flex min-h-14 items-center gap-2 rounded-md bg-surface-container-highest pl-4 pr-1 outline-2 outline-transparent transition-[outline-color] focus-within:outline-primary",
          error && "outline-error",
        )}
      >
        {icon && <Icon name={icon} className="text-on-surface-variant" />}
        <input
          id={id}
          type={type}
          value={value}
          autoFocus={autoFocus}
          inputMode={inputMode}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
          className={cn(
            "h-14 min-w-0 flex-1 bg-transparent type-body-lg text-on-surface outline-none placeholder:text-on-surface-variant/60",
            mono && "font-mono text-sm",
          )}
        />
        {trailing ?? <span className="w-3" />}
      </div>
      {(error || hint) && (
        <p className={cn("mt-1 px-1 type-label", error ? "text-error" : "text-on-surface-variant")}>
          {error || hint}
        </p>
      )}
    </div>
  )
}

export function Select({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  className?: string
}) {
  const id = useId()
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1 block px-1 type-label text-on-surface-variant">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-14 w-full appearance-none rounded-md bg-surface-container-highest pl-4 pr-10 type-body-lg text-on-surface outline-2 outline-transparent focus:outline-primary"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} className="bg-surface-container text-on-surface">
              {o.label}
            </option>
          ))}
        </select>
        <Icon
          name="keyboard_arrow_down"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
        />
      </div>
    </div>
  )
}

/** Expressive 連結ボタングループ（選択中のみ pill、未選択はスクエア寄り） */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  compact,
}: {
  options: { value: T; label: string; icon?: string; badge?: number }[]
  value: T
  onChange: (v: T) => void
  className?: string /** 項目数が多い場合: アイコンは選択中のみ表示し、内容幅に合わせて横スクロール可能にする */
  compact?: boolean
}) {
  return (
    <div role="tablist" className={cn("no-scrollbar flex gap-1 overflow-x-auto", className)}>
      {options.map((o) => {
        const sel = o.value === value
        return (
          <motion.button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={sel}
            onClick={() => onChange(o.value)}
            initial={false}
            animate={{ borderRadius: sel ? 24 : 10 }}
            whileTap={{ scale: 0.96, borderRadius: 8 }}
            transition={springs.spatial.fast}
            className={cn(
              stateLayer,
              "inline-flex h-12 min-w-12 shrink-0 grow items-center justify-center gap-1.5 whitespace-nowrap type-label-lg transition-colors",
              compact ? "px-3" : "basis-0 px-4",
              sel
                ? "bg-primary text-on-primary emphasized"
                : "bg-surface-container-high text-on-surface-variant",
            )}
          >
            {o.icon && (!compact || sel) && <Icon name={o.icon} size={20} filled={sel} />}
            {o.label}
            {!!o.badge && (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[11px] font-bold leading-[18px]",
                  sel
                    ? "bg-on-primary text-primary"
                    : "bg-surface-container-highest text-on-surface",
                )}
              >
                {o.badge}
              </span>
            )}
          </motion.button>
        )
      })}
    </div>
  )
}

/** プライマリタブ（スプリングで移動するインジケーター付き） */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
}: {
  tabs: { value: T; label: string; icon?: string }[]
  value: T
  onChange: (v: T) => void
  layoutId: string
}) {
  return (
    <div role="tablist" className="flex shrink-0 border-b border-outline-variant">
      {tabs.map((t) => {
        const sel = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={sel}
            onClick={() => onChange(t.value)}
            className={cn(
              stateLayer,
              "relative flex h-12 flex-1 items-center justify-center gap-1.5 type-label-lg",
              sel ? "text-primary emphasized" : "text-on-surface-variant",
            )}
          >
            {t.icon && <Icon name={t.icon} size={20} filled={sel} />}
            {t.label}
            {sel && (
              <motion.span
                layoutId={layoutId}
                transition={springs.spatial.default}
                className="absolute inset-x-4 bottom-0 h-[3px] rounded-t-full bg-primary"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Card({
  children,
  className,
  onClick,
  selected,
  tone = "default",
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
  selected?: boolean
  tone?: "default" | "low" | "high" | "outlined"
}) {
  const bg = selected
    ? "bg-secondary-container text-on-secondary-container"
    : tone === "low"
      ? "bg-surface-container-low"
      : tone === "high"
        ? "bg-surface-container-high"
        : tone === "outlined"
          ? "border border-outline-variant"
          : "bg-surface-container"
  if (!onClick) {
    return (
      <motion.div
        initial={false}
        animate={{ borderRadius: selected ? 28 : 16 }}
        transition={springs.spatial.default}
        className={cn(bg, className)}
      >
        {children}
      </motion.div>
    )
  }
  return (
    <motion.div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick()}
      initial={false}
      animate={{ borderRadius: selected ? 28 : 16 }}
      whileTap={{ scale: 0.985, borderRadius: 24 }}
      transition={springs.spatial.default}
      className={cn(stateLayer, "cursor-pointer select-none text-left", bg, className)}
    >
      {children}
    </motion.div>
  )
}

export type Tone = "neutral" | "primary" | "success" | "warning" | "error" | "info"
const TONE: Record<Tone, string> = {
  neutral: "bg-surface-container-highest text-on-surface-variant",
  primary: "bg-primary-container text-on-primary-container",
  success: "bg-success-container text-on-success-container",
  warning: "bg-warning-container text-on-warning-container",
  error: "bg-error-container text-on-error-container",
  info: "bg-info-container text-on-info-container",
}
export const TONE_ICON: Record<Tone, string> = {
  neutral: "info",
  primary: "info",
  success: "check_circle",
  warning: "warning",
  error: "error",
  info: "info",
}

export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: Tone
  icon?: string
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 type-label",
        TONE[tone],
        className,
      )}
    >
      {icon && <Icon name={icon} size={14} filled />}
      {children}
    </span>
  )
}

export function Banner({
  tone = "info",
  title,
  children,
  actions,
  icon,
  className,
}: {
  tone?: Tone
  title?: ReactNode
  children?: ReactNode
  actions?: ReactNode
  icon?: string
  className?: string
}) {
  return (
    <div className={cn("flex gap-3 rounded-lgi p-4", TONE[tone], className)}>
      <Icon name={icon ?? TONE_ICON[tone]} filled className="mt-0.5" />
      <div className="min-w-0 flex-1">
        {title && <p className="type-title emphasized">{title}</p>}
        {children && <div className="type-body">{children}</div>}
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onClick,
  className,
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate type-body-lg">{title}</span>
        {subtitle && (
          <span className="block truncate type-body text-on-surface-variant">{subtitle}</span>
        )}
      </span>
      {trailing}
    </>
  )
  const cls = cn(
    "flex min-h-14 w-full items-center gap-4 rounded-lg px-4 py-2 text-left",
    className,
  )
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(stateLayer, cls)}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function IconBox({
  icon,
  tone = "neutral",
  filled = true,
}: {
  icon: string
  tone?: Tone
  filled?: boolean
}) {
  return (
    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-md", TONE[tone])}>
      <Icon name={icon} filled={filled} />
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-md", className)} />
}

/** M3 Expressive ローディングインジケーター（回転しながら形状がモーフする） */
export function LoadingIndicator({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <motion.span
      role="status"
      aria-label="読み込み中"
      className={cn("inline-block shrink-0 bg-current", className)}
      style={{ width: size, height: size }}
      animate={{
        rotate: [0, 90, 180, 270, 360],
        borderRadius: ["50%", "28%", "50% 22% 50% 22%", "32%", "50%"],
        scale: [1, 0.86, 1, 0.86, 1],
      }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
    />
  )
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: string
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-8 py-12 text-center">
      <span className="grid h-20 w-20 place-items-center rounded-xl bg-surface-container-high text-on-surface-variant">
        <Icon name={icon} size={40} />
      </span>
      <p className="type-title-lg emphasized">{title}</p>
      {children && <div className="max-w-xs type-body text-on-surface-variant">{children}</div>}
      {action}
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-2 px-1 pt-2">
      <h3 className="type-label-lg emphasized text-primary">{children}</h3>
      {action}
    </div>
  )
}

export function Centered({ children }: { children?: ReactNode }) {
  return (
    <div className="grid h-full min-h-40 place-items-center text-primary">
      {children ?? <LoadingIndicator />}
    </div>
  )
}
