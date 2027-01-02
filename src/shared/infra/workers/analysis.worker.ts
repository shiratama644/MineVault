import { serve } from "@shared/infra/workers/protocol"
import { handlers } from "@shared/infra/workers/tasks/analysis"

serve(handlers)
