import type { ReactNode } from "react"
import { LoadingIndicator } from "@/components/ui/Feedback"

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
