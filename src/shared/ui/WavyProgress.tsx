import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { motion } from "motion/react"
import { useEffect, useId, useRef, useState } from "react"

const WAVELENGTH = 24
const AMP = 3
const H = 14

/** M3 Expressive 調の Wavy Progress Indicator（determinate / indeterminate） */
export function WavyProgress({
  value,
  indeterminate = false,
  paused = false,
  className,
}: {
  value?: number
  indeterminate?: boolean
  paused?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(240)
  const id = useId().replace(/:/g, "")
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(40, el.clientWidth)))
    ro.observe(el)
    setW(Math.max(40, el.clientWidth))
    return () => ro.disconnect()
  }, [])
  const v = Math.min(1, Math.max(0, value ?? 0))
  const waves = Math.ceil(w / WAVELENGTH) + 2
  let d = `M ${-WAVELENGTH} ${H / 2}`
  for (let i = 0; i < waves; i++)
    d += ` q ${WAVELENGTH / 4} ${-AMP * 2} ${WAVELENGTH / 2} 0 t ${WAVELENGTH / 2} 0`
  const activeW = indeterminate ? w * 0.42 : Math.max(0, v * w - (v > 0 && v < 1 ? 4 : 0))
  const restX = v * w + 6
  return (
    <div
      ref={ref}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(v * 100)}
      className={cn("h-[14px] w-full text-primary", className)}
    >
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="block overflow-visible">
        <defs>
          <clipPath id={id}>
            {indeterminate ? (
              <rect
                className={paused ? undefined : "wavy-indeterminate"}
                x={0}
                y={0}
                width={activeW}
                height={H}
                style={{ transformBox: "view-box" }}
              />
            ) : (
              <motion.rect
                x={0}
                y={0}
                height={H}
                initial={false}
                animate={{ width: activeW }}
                transition={springs.spatial.default}
              />
            )}
          </clipPath>
        </defs>
        {!indeterminate && restX < w - 2 && (
          <line
            x1={restX}
            x2={w - 2}
            y1={H / 2}
            y2={H / 2}
            strokeWidth={4}
            strokeLinecap="round"
            className="stroke-secondary-container"
          />
        )}
        {indeterminate && (
          <line
            x1={2}
            x2={w - 2}
            y1={H / 2}
            y2={H / 2}
            strokeWidth={4}
            strokeLinecap="round"
            className="stroke-secondary-container"
            opacity={0.6}
          />
        )}
        <g clipPath={`url(#${id})`}>
          <path
            d={d}
            fill="none"
            stroke="currentColor"
            strokeWidth={4}
            strokeLinecap="round"
            className={paused ? undefined : "wavy-flow"}
          />
        </g>
        {!indeterminate && <circle cx={w - 2} cy={H / 2} r={2} fill="currentColor" />}
      </svg>
    </div>
  )
}
