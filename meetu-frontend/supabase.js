import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SUPABASE_URL = 'https://wpxxrpkodmeitnzoxfxf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndweHhycGtvZG1laXRuem94ZnhmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkyODMzMzQsImV4cCI6MjA5NDg1OTMzNH0.OD7mAE06X-ErczUchAn_UIah1AR3Ljfje744iGNsDUw'; 

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    // wrapping the AsyncStorage methods stops the background token refresh from failing silently
    storage: {
      getItem: async (key) => {
        try {
          return await AsyncStorage.getItem(key);
        } catch {
          return null;
        }
      },
      setItem: async (key, value) => {
        try {
          await AsyncStorage.setItem(key, value);
        } catch {}
      },
      removeItem: async (key) => {
        try {
          await AsyncStorage.removeItem(key);
        } catch {}
      },
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});