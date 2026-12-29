import { serve } from "./protocol"
import { handlers } from "./tasks/zip"

serve(handlers)
