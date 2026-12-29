import { serve } from "@/workers/protocol"
import { handlers } from "@/workers/tasks/analysis"

serve(handlers)
