import { serve } from "./protocol"
import { handlers } from "./tasks/hash"

serve(handlers)
