import { createContext } from 'react'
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

export interface SocialContextValue {
  friends: FriendView[]
  requests: SocialRequestView[]
  ready: boolean
  error: string | null
  refresh: () => Promise<void>
  sendFriendRequest: (username: string) => Promise<void>
  acceptRequest: (id: string) => Promise<void>
  declineRequest: (id: string) => Promise<void>
  declineAllRequests: () => Promise<void>
  removeFriend: (friendId: string) => Promise<void>
}

export const SocialContext = createContext<SocialContextValue | null>(null)
