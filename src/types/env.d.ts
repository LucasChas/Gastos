/// <reference types="expo/types" />

// Variables públicas inyectadas por Expo en tiempo de build (ver .env.example).
declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_SUPABASE_URL?: string;
    EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
  }
}
