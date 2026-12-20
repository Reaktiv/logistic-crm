import { AppShell } from "@/components/app-shell";

// Auth is enforced before this renders: src/proxy.ts verifies the Supabase session on
// every request and redirects signed-out visitors to /login. Data itself is protected by
// Row Level Security (anon has no access), so this shell can stay static.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
