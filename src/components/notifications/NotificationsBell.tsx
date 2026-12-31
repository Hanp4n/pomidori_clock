import { useState } from 'react'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { useSocial } from '@/context/social/SocialHook'
import RequestsSection from '@/components/social/RequestsSection'

const NotificationsBell = () => {
  const { requests } = useSocial()
  const count = requests.length
  const [open, setOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={next => { if (!next && dialogOpen) return; setOpen(next) }}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? `Notifications (${count} pending)` : 'Notifications'}
        >
          <Bell />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground"
            >
              {count > 9 ? '9+' : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-2">
        <PopoverHeader>
          <PopoverTitle>Notifications</PopoverTitle>
        </PopoverHeader>
        <RequestsSection compact onDialogOpenChange={setDialogOpen} />
      </PopoverContent>
    </Popover>
  )
}

export default NotificationsBell
