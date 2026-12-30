import { serve } from "@/lib/workers/protocol"
import { handlers } from "@/lib/workers/tasks/analysis"

serve(handlers)
