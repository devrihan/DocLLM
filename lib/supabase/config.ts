export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

/** Without these, `npm run dev` works with no sign-in, and a deployed app refuses to call Gemini. */
export const authEnabled = SUPABASE_URL !== "" && SUPABASE_KEY !== "";
