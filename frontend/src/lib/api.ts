
import { supabase } from './supabase'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'

export async function apiFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession()

  if (sessionError) {
    throw new Error(`Authentication error: ${sessionError.message}`)
  }

  if (!session?.access_token) {
    throw new Error('Please login before accessing this service.')
  }

  const headers = new Headers(options.headers)

  headers.set('Authorization', `Bearer ${session.access_token}`)

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  return fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...options,
    headers,
  })
}
