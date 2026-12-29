import { serve } from "@/workers/protocol"
import { handlers } from "@/workers/tasks/zip"

serve(handlers)
