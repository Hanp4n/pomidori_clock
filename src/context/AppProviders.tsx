import React from 'react'
import AuthProvider from './auth/AuthProvider'
import { ConnectivityProvider } from './connectivity/ConnectivityProvider'
import { SyncProvider } from './sync/SyncProvider'
import { SocialProvider } from './social/SocialProvider'
import TaskProvider from './task/TaskProvider'
import PomodoroConfigProvider from './pomodoro-config/PomodoroConfigProvider'
import DbProvider from './db/DbProvider'
import { Toaster } from '@/components/ui/toast'

const AppProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <DbProvider>
      <AuthProvider>
        <ConnectivityProvider>
          <SyncProvider>
            <SocialProvider>
              <TaskProvider>
                <PomodoroConfigProvider>
                  {children}
                  <Toaster />
                </PomodoroConfigProvider>
              </TaskProvider>
            </SocialProvider>
          </SyncProvider>
        </ConnectivityProvider>
      </AuthProvider>
    </DbProvider>
  )
}

export default AppProviders