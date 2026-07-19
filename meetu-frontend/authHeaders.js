import { supabase } from './supabase';

// attaches the caller's verified supabase session token so the backend can
// authenticate the request instead of trusting a client-supplied userId
export const authHeaders = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${session?.access_token}` };
};
