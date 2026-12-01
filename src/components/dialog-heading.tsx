import type { ReactNode } from "react"
import { Info } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

/** Keep optional instructions beside the title, with a screen-reader description. */
export function DialogHeading({
  title,
  help,
  description,
  className,
}: {
  title: string
  help?: ReactNode
  description?: ReactNode
  className?: string
}) {
  return (
    <DialogHeader className={className}>
      <div className="flex items-center gap-2">
        <DialogTitle>{title}</DialogTitle>
        {help && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 text-muted-foreground"
                  data-dialog-help
                  aria-label={`About ${title.toLowerCase()}`}
                >
                  <Info className="size-4" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="z-[120] max-w-72" sideOffset={6}>
                {help}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
      {(description || help) && (
        <DialogDescription className={description ? undefined : "sr-only"}>
          {description || help}
        </DialogDescription>
      )}
    </DialogHeader>
  )
}
