
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export type AppRole = 'Student' | 'Staff' | 'Admin'
export type StaffRequestStatus = 'pending' | 'approved' | 'rejected' | null

export interface AuthUser {
  id: string
  name: string
  email: string
  role: AppRole
  staffRequestStatus: StaffRequestStatus
}

interface AuthContextType {
  user: AuthUser | null
  loading: boolean
  isPasswordRecovery: boolean
  signOut: () => Promise<void>
  refreshUser: () => Promise<void>
  clearPasswordRecovery: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function mapRole(role: string | null | undefined): AppRole {
  switch (role) {
    case 'staff':
    case 'department_head':
      return 'Staff'

    case 'university_admin':
    case 'super_admin':
      return 'Admin'

    default:
      return 'Student'
  }
}

async function getUserFromSession(
  session: Session | null,
): Promise<AuthUser | null> {
  if (!session?.user) return null

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', session.user.id)
    .single()

  if (profileError) {
    console.error('Profile fetch error:', profileError.message)
    return null
  }

  const { data: staffRequest, error: requestError } = await supabase
    .from('staff_registration_requests')
    .select('status')
    .eq('user_id', session.user.id)
    .maybeSingle()

  if (requestError) {
    console.error('Staff request fetch error:', requestError.message)
  }

  const requestStatus = (
    staffRequest?.status === 'pending' ||
    staffRequest?.status === 'approved' ||
    staffRequest?.status === 'rejected'
  )
    ? staffRequest.status
    : null

  return {
    id: session.user.id,
    name:
      profile?.full_name ||
      session.user.user_metadata?.full_name ||
      'User',
    email: session.user.email || '',
    role: mapRole(profile?.role),
    staffRequestStatus: requestStatus,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)

  const refreshUser = async () => {
    const { data, error } = await supabase.auth.getSession()

    if (error) {
      console.error('Session refresh error:', error.message)
      return
    }

    const appUser = await getUserFromSession(data.session)
    setUser(appUser)
  }

  const clearPasswordRecovery = () => {
    setIsPasswordRecovery(false)
  }

  useEffect(() => {
    let mounted = true

    const loadInitialSession = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (error) {
        console.error('Session error:', error.message)
      }

      const appUser = await getUserFromSession(data.session)

      if (mounted) {
        setUser(appUser)
        setLoading(false)
      }
    }

    void loadInitialSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return

      if (event === 'PASSWORD_RECOVERY' && session) {
        setIsPasswordRecovery(true)
      }

      if (event === 'SIGNED_OUT') {
        setUser(null)
        setIsPasswordRecovery(false)
        setLoading(false)
        return
      }

      if (!session) {
        setUser(null)
        setLoading(false)
        return
      }

      setTimeout(() => {
        if (!mounted) return

        void getUserFromSession(session).then((appUser) => {
          if (mounted) {
            setUser(appUser)
            setLoading(false)
          }
        })
      }, 0)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const signOut = async () => {
    const { error } = await supabase.auth.signOut()

    if (error) {
      throw error
    }

    setUser(null)
    setIsPasswordRecovery(false)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isPasswordRecovery,
        signOut,
        refreshUser,
        clearPasswordRecovery,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider')
  }

  return context
}
