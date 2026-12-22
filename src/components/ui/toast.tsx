import { Toast as ToastPrimitive } from 'radix-ui'
import { IconX } from '@tabler/icons-react'

import { cn } from '@/lib/utils'
import { dismissToast, useToasts } from '@/hooks/use-toast'

/** Toast viewport + every queued toast. Mount once, near the app root. */
function Toaster() {
  const toasts = useToasts()

  return (
    <ToastPrimitive.Provider>
      {toasts.map(item => (
        <ToastPrimitive.Root
          key={item.id}
          open
          onOpenChange={open => { if (!open) dismissToast(item.id) }}
          className={cn(
            'flex items-start gap-3 rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-lg',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-full',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-right-full',
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <ToastPrimitive.Title className="text-sm font-semibold">{item.title}</ToastPrimitive.Title>
            {item.description && (
              <ToastPrimitive.Description className="text-sm text-muted-foreground">{item.description}</ToastPrimitive.Description>
            )}
          </div>
          <ToastPrimitive.Close aria-label="Dismiss" className="shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <IconX className="size-4" />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport className="fixed right-0 bottom-16 z-100 flex max-h-dvh w-full flex-col gap-2 p-4 outline-none sm:bottom-0 sm:max-w-sm" />
    </ToastPrimitive.Provider>
  )
}

export { Toaster }
