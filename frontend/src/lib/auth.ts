
import { supabase } from './supabase'

export type RegistrationType = 'student' | 'staff'

export async function signUpWithEmail(
  name: string,
  mobile: string,
  email: string,
  password: string,
  registrationType: RegistrationType = 'student',
) {
  return await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: name,
        mobile,
        role: 'student',
        registration_type: registrationType,
      },
    },
  })
}

export async function signInWithEmail(
  email: string,
  password: string,
) {
  return await supabase.auth.signInWithPassword({
    email,
    password,
  })
}

export async function sendPasswordResetEmail(email: string) {
  return await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  })
}

export async function signOutUser() {
  return await supabase.auth.signOut()
}
