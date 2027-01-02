import AppShell from "@app/layout/AppShell"
import { MotionConfig } from "motion/react"

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppShell />
    </MotionConfig>
  )
}
