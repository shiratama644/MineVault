import { useId } from "react"
import { Icon } from "@/components/ui/Icon"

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
