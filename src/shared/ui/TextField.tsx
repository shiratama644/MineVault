import { cn } from "@shared/lib/utils"
import { Icon } from "@shared/ui/Icon"
import { type ReactNode, useId } from "react"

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
