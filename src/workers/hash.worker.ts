import { serve } from "@/workers/protocol"
import { handlers } from "@/workers/tasks/hash"

serve(handlers)
