import { useState } from 'react'
import { IconDotsVertical } from '@tabler/icons-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useSocial } from '@/context/social/SocialHook'
import { isFriendActive, modeLabel } from '@/context/social/social-status'
import type { FriendView } from '@/context/social/SocialContext'
import AddFriendDialog from './AddFriendDialog'
import NewCoStudyDialog from './NewCoStudyDialog'

const FriendRow = ({ friend }: { friend: FriendView }) => {
  const { removeFriend, onlineIds } = useSocial()
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Online = connected right now (presence), independent of the timer.
  const online = onlineIds.has(friend.id)
  const working = online && isFriendActive(friend.timer)
  const initial = (friend.username[0] ?? '?').toUpperCase()
  const subtitle = online
    ? (working && friend.taskTitle ? `Online · ${friend.taskTitle}` : 'Online')
    : 'Offline'

  const remove = async () => {
    setRemoving(true)
    setError(null)
    try {
      await removeFriend(friend.id)
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setRemoving(false)
    }
  }

  return (
    <li className="flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-muted/50">
      <span className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
        {initial}
        {online && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-card bg-emerald-500"
          />
        )}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-semibold text-foreground">{friend.username}</p>
          {working && friend.timer && (
            <Badge variant="secondary">{modeLabel(friend.timer.mode)}</Badge>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Options for ${friend.username}`}>
            <IconDotsVertical />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-52 gap-1.5 p-2">
          <Button variant="destructive" size="sm" className="justify-start" onClick={() => { void remove() }} disabled={removing}>
            {removing ? 'Removing…' : 'Remove friend'}
          </Button>
          {error && <p role="alert" className="px-1 text-xs text-destructive">{error}</p>}
        </PopoverContent>
      </Popover>
    </li>
  )
}

const FriendsCard = () => {
  const { friends, ready, onlineIds } = useSocial()

  // Online first, then by name; the timer no longer decides the order.
  const sortedFriends = [...friends].sort((a, b) =>
    Number(onlineIds.has(b.id)) - Number(onlineIds.has(a.id)) || a.username.localeCompare(b.username),
  )

  return (
    <div className="flex flex-col rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-foreground">Friends</h2>
          <span className="text-xs tabular-nums text-muted-foreground">{friends.length}</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <NewCoStudyDialog />
          <AddFriendDialog />
        </div>
      </div>

      {sortedFriends.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {ready ? 'No friends yet. Add one by nickname.' : 'Loading friends…'}
        </p>
      ) : (
        <ul role="list" className="mt-2 flex flex-col">
          {sortedFriends.map(friend => <FriendRow key={friend.id} friend={friend} />)}
        </ul>
      )}
    </div>
  )
}

export default FriendsCard
