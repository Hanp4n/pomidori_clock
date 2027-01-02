import { createContext } from 'react'
import type { RemoteCoStudySession } from '@/db/schema.postgres'
import type { FriendTimer } from './social-status'

export type FriendView = {
  id: string
  username: string
  timer: FriendTimer | null
  taskTitle: string | null
}

export type SocialRequestView = {
  id: string
  senderId: string
  senderName: string
  type: 'friend' | 'co_study'
  createdAt: string
}

export type CoStudySessionView = RemoteCoStudySession & {
  creatorName: string
  /** Usernames aligned with participant_ids by index. */
  participantNames: string[]
}

export type CoStudyTimes = {
  focus_time: number
  short_break_time: number
  long_break_time: number
  long_break_count: number
}

export type CoStudyClockPatch = {
  mode: RemoteCoStudySession['mode']
  remaining: number
  running: boolean
  focus_streak?: number
}

export interface SocialContextValue {
  friends: FriendView[]
  requests: SocialRequestView[]
  /** User ids currently connected to the app (their own presence key). */
  onlineIds: Set<string>
  ready: boolean
  error: string | null
  refresh: () => Promise<void>
  sendFriendRequest: (username: string) => Promise<void>
  acceptRequest: (id: string) => Promise<void>
  declineRequest: (id: string) => Promise<void>
  declineAllRequests: () => Promise<void>
  removeFriend: (friendId: string) => Promise<void>
  /** The co-study room this user is currently inside, if any. */
  coStudySession: CoStudySessionView | null
  /** Live rooms this user was in and left, newest first. */
  leftCoStudySessions: CoStudySessionView[]
  startCoStudy: (friendIds: string[], times: CoStudyTimes) => Promise<void>
  leaveCoStudy: () => Promise<void>
  rejoinCoStudy: (id: string) => Promise<void>
  /** Writes the shared clock (any participant may drive it). */
  updateCoStudyClock: (patch: CoStudyClockPatch) => Promise<void>
  /** Edits the room's phase durations; resets the clock if the current phase changed. */
  updateCoStudySettings: (times: CoStudyTimes) => Promise<void>
}

export const SocialContext = createContext<SocialContextValue | null>(null)
