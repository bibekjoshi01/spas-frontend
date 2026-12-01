import { toast } from "sonner"
import { toTitleCase } from "@/lib/utils/title-case"

export const notifier = {
  success(message: string) {
    toast.success(toTitleCase(message))
  },

  error(message: string) {
    toast.error(toTitleCase(message))
  },

  warning(message: string) {
    toast.warning(toTitleCase(message))
  },

  info(message: string) {
    toast.info(toTitleCase(message))
  },
}
