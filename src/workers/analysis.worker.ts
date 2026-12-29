import { serve } from "./protocol"
import { handlers } from "./tasks/analysis"

serve(handlers)
