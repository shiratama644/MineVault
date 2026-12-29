import { MotionConfig } from "motion/react"
import AppShell from "@/app/AppShell"

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppShell />
    </MotionConfig>
  )
}
