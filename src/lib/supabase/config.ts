/** Session cookie name, the same in the browser and in the proxy whatever address the app is opened at. */
export const AUTH_COOKIE = "sb-dispatch-auth";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

/**
 * Supabase URL for the browser.
 * Local development only: when Supabase runs on this computer (URL points at 127.0.0.1) and the
 * app is opened from another device on the network (a phone at http://<computer-ip>:3000),
 * "127.0.0.1" would mean the phone itself. Use the address the page was opened at instead.
 * A hosted Supabase URL is never changed.
 */
export function browserSupabaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  if (typeof window === "undefined") return configured;
  try {
    const url = new URL(configured);
    const pageHost = window.location.hostname;
    if (LOCAL_HOSTS.has(url.hostname) && !LOCAL_HOSTS.has(pageHost)) {
      url.hostname = pageHost;
      return url.toString().replace(/\/$/, "");
    }
  } catch {
    // fall through to the configured value
  }
  return configured;
}
