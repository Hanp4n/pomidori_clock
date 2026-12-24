import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/auth/AuthHook'
import { useSocial } from '@/context/social/SocialHook'
import FriendsCard from './FriendsCard'
import CoStudyRoomCard from './CoStudyRoomCard'
import RequestsSection from './RequestsSection'

const SocialView = ({ onOpenTimer }: { onOpenTimer?: () => void } = {}) => {
  const navigate = useNavigate()
  const { status } = useAuth()
  const { error } = useSocial()

  if (status !== 'authenticated') {
    return (
      <section aria-label="Social" className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <h2 className="text-sm font-semibold text-foreground">Social</h2>
        <p className="mt-1 text-sm text-muted-foreground">Sign in to use friends and co-study.</p>
        <Button variant="primary" size="sm" className="mt-4" onClick={() => navigate('/')}>
          Sign in
        </Button>
      </section>
    )
  }

  return (
    <section aria-label="Social" className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        <FriendsCard />
        <div className="flex flex-col gap-4">
          <CoStudyRoomCard onOpenTimer={onOpenTimer} />
          <RequestsSection />
        </div>
      </div>
    </section>
  )
}

export default SocialView
