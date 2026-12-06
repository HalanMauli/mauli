import { createClient } from '@supabase/supabase-js'

// Capture the invitation callback before Supabase Auth consumes and clears its URL hash.
export const inviteCallbackAtLoad = typeof window !== 'undefined' && new URLSearchParams(window.location.hash.slice(1)).get('type') === 'invite'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabase = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey)
  : null

