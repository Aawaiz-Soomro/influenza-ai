// Browser client. It must only ever use a PUBLIC key (publishable / anon): row-level security protects the data.
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL

// VITE_SUPABASE_PUBLISHABLE_KEY is read first. (An older VITE_SUPABASE_ANON_KEY set in the Vercel project held the
// service_role key and overrides .env, so the website no longer relies on that name.)
const candidate: string =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''

/** True if the key is a secret/admin key that must never be shipped to browsers. */
function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

if (isSecretKey(candidate)) {
  throw new Error('Refusing to start: the website was given a secret Supabase key. Use the publishable (public) key.')
}

export const supabase = createClient(supabaseUrl, candidate)
