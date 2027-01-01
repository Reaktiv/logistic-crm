"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Building2, ChevronDown, Headset, LayoutDashboard, LogOut, Menu, Package, Plus, Settings, SlidersHorizontal, Tags, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadSearch } from "@/components/load-search";
import { LoadSheet } from "@/components/load-sheet";
import { ZoneClocks } from "@/components/zone-clocks";
import { getSupabase } from "@/lib/supabase/client";
import { startRealtime, stopRealtime } from "@/lib/realtime";
import { openLoadSheet, useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Update Board", icon: LayoutDashboard },
  { href: "/loads", label: "Loads", icon: Package },
  { href: "/dispatchers", label: "Dispatchers", icon: Headset },
];
const SETTINGS_NAV = [
  { href: "/settings/companies", label: "Companies", icon: Building2 },
  { href: "/settings/drivers", label: "Drivers", icon: Truck },
  { href: "/settings/dispatchers", label: "Dispatchers", icon: Headset },
  { href: "/settings/statuses", label: "Statuses", icon: Tags },
  { href: "/settings/general", label: "General", icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const ready = useApp((s) => s.ready);

  useEffect(() => {
    void startRealtime();
    return () => stopRealtime();
  }, []);

  const mobile = useIsMobile();

  return (
    <div className={cn("flex h-full", mobile && "flex-col")}>
      {mobile ? <MobileNav /> : <Sidebar />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* outside the scrolling area: the clocks stay in view on every page */}
        <ZoneClocks />
        <main className="min-h-0 flex-1 overflow-auto bg-white">
          {!ready && <p className="p-6 text-sm text-muted-foreground">Loading…</p>}
          <div hidden={!ready}>{children}</div>
        </main>
      </div>
      <LoadSheet />
    </div>
  );
}

// Phone layout below 768px: a top bar and a slide-in menu instead of the fixed sidebar.
const MOBILE_QUERY = "(max-width: 767px)";
function subscribeMobile(cb: () => void) {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function useIsMobile() {
  return useSyncExternalStore(subscribeMobile, () => window.matchMedia(MOBILE_QUERY).matches, () => false);
}

/** Phones: top bar (menu, title, connection, search, add load) + the menu as a drawer. */
function MobileNav() {
  const [open, setOpen] = useState(false);
  const connection = useApp((s) => s.connection);
  const live = connection === "live";
  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b bg-neutral-50 px-2">
        <button
          type="button"
          aria-label="Open menu"
          className="grid size-10 place-items-center rounded-md text-neutral-800 active:bg-neutral-200"
          onClick={() => setOpen(true)}
        >
          <Menu className="size-5" />
        </button>
        <span className="text-[15px] font-semibold tracking-tight">Dispatch CRM</span>
        <span
          data-testid="connection"
          data-state={connection}
          title={live ? "Live" : "Reconnecting…"}
          className={cn("ml-1 size-2 rounded-full", live ? "bg-green-600" : "animate-pulse bg-amber-500")}
        />
        <div className="ml-auto flex items-center gap-1.5">
          <LoadSearch compact />
          <Button size="sm" className="h-9 gap-1 px-3" onClick={() => openLoadSheet()}>
            <Plus className="size-4" /> Add load
          </Button>
        </div>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 flex">
          <SidebarFull mobile onClose={() => setOpen(false)} />
          <button type="button" aria-label="Close menu" className="flex-1 bg-black/40" onClick={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

// Sidebar open/closed is remembered per browser.
const SIDEBAR_KEY = "sidebar-closed";
const SIDEBAR_EVENT = "sidebar-change";
function subscribeSidebar(cb: () => void) {
  window.addEventListener(SIDEBAR_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SIDEBAR_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function setSidebarClosed(closed: boolean) {
  try {
    if (closed) localStorage.setItem(SIDEBAR_KEY, "1");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    // storage unavailable: the choice just is not remembered
  }
  window.dispatchEvent(new Event(SIDEBAR_EVENT));
}
function readSidebarClosed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

function Sidebar() {
  const closed = useSyncExternalStore(subscribeSidebar, readSidebarClosed, () => false);
  return closed ? <SidebarRail /> : <SidebarFull />;
}

/** Closed sidebar: a thin strip with just enough to reopen it, add a load and see the connection. */
function SidebarRail() {
  const connection = useApp((s) => s.connection);
  const live = connection === "live";
  const iconButton = "grid size-8 place-items-center rounded-md text-neutral-700 hover:bg-neutral-200/60";
  return (
    <aside className="flex w-11 shrink-0 flex-col items-center gap-2 border-r bg-neutral-50 py-3">
      <button type="button" aria-label="Open sidebar" title="Open sidebar" className={iconButton} onClick={() => setSidebarClosed(false)}>
        <Menu className="size-4" />
      </button>
      <Button size="icon" aria-label="Add load" title="Add load" onClick={() => openLoadSheet()}>
        <Plus className="size-4" />
      </Button>
      <LoadSearch compact />
      <span
        data-testid="connection"
        data-state={connection}
        title={live ? "Live" : "Reconnecting…"}
        className={cn("mt-auto mb-1 size-2 rounded-full", live ? "bg-green-600" : "animate-pulse bg-amber-500")}
      />
    </aside>
  );
}

function SidebarFull({ mobile = false, onClose }: { mobile?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  // Settings is a collapsible group: closed by default, already open when a settings page is shown.
  const [settingsOpen, setSettingsOpen] = useState(() => pathname.startsWith("/settings"));
  const link = ({ href, label, icon: Icon }: (typeof NAV)[number], nested = false) => {
    const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
    return (
      <Link
        key={href}
        href={href}
        onClick={onClose}
        className={cn(
          "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-neutral-700 hover:bg-neutral-200/60",
          mobile && "py-2.5 text-base",
          nested && "pl-2.5",
          active && "bg-neutral-200 font-medium text-neutral-950",
        )}
      >
        <Icon className={cn("size-4 shrink-0", active ? "text-neutral-900" : "text-neutral-500")} />
        {label}
      </Link>
    );
  };

  return (
    <aside className={cn("flex shrink-0 flex-col border-r bg-neutral-50", mobile ? "h-full w-72 max-w-[85vw] shadow-xl" : "w-48")}>
      <div className="flex items-center justify-between pt-3 pr-2 pb-2 pl-4">
        <span className="text-sm font-semibold tracking-tight">Dispatch CRM</span>
        <button
          type="button"
          aria-label="Close sidebar"
          title="Close sidebar"
          className="grid size-7 place-items-center rounded-md text-neutral-600 hover:bg-neutral-200/60 hover:text-neutral-950"
          onClick={() => (onClose ? onClose() : setSidebarClosed(true))}
        >
          <X className={mobile ? "size-5" : "size-4"} />
        </button>
      </div>
      {/* on phones Add load and Search live in the top bar */}
      {!mobile && (
        <div className="px-3 pb-3">
          <Button className="w-full justify-start gap-1.5" onClick={() => openLoadSheet()}>
            <Plus className="size-4" /> Add load
          </Button>
          <div className="mt-2">
            <LoadSearch />
          </div>
        </div>
      )}
      <nav className="flex-1 space-y-0.5 overflow-auto px-3">
        {NAV.map((n) => link(n))}
        <button
          type="button"
          aria-expanded={settingsOpen}
          aria-controls="settings-nav"
          onClick={() => setSettingsOpen((o) => !o)}
          className={cn(
            "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm text-neutral-700 hover:bg-neutral-200/60",
            mobile && "py-2.5 text-base",
            !settingsOpen && pathname.startsWith("/settings") && "bg-neutral-200 font-medium text-neutral-950",
          )}
        >
          <span className="flex items-center gap-2">
            <Settings className="size-4 shrink-0 text-neutral-500" />
            Settings
          </span>
          <ChevronDown className={cn("size-4 text-neutral-500 transition-transform", settingsOpen && "rotate-180")} />
        </button>
        {settingsOpen && (
          <div id="settings-nav" className="ml-[18px]">
            {SETTINGS_NAV.map((n, i) => (
              // tree connector: a trunk down the left side and a rounded elbow into every item
              <div key={n.href} className="relative pt-0.5 pl-4">
                {i < SETTINGS_NAV.length - 1 && (
                  <span aria-hidden className="absolute top-0 bottom-0 left-0 border-l border-neutral-300" />
                )}
                <span
                  aria-hidden
                  className="absolute top-0 left-0 h-[calc(50%+1px)] w-3 rounded-bl-[10px] border-b border-l border-neutral-300"
                />
                {link(n, true)}
              </div>
            ))}
          </div>
        )}
      </nav>
      <div className="space-y-2 border-t px-4 py-3">
        <ConnectionIndicator testId={mobile ? undefined : "connection"} />
        <LogoutButton />
      </div>
    </aside>
  );
}

function LogoutButton() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        className="flex items-center gap-2 text-sm text-neutral-600 hover:text-neutral-950"
        onClick={() => setOpen(true)}
      >
        <LogOut className="size-4 shrink-0" />
        Logout
      </button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Log out?</DialogTitle>
            <DialogDescription>
              This screen will stop receiving live updates until someone logs in again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              data-testid="confirm-logout"
              onClick={async () => {
                setBusy(true);
                stopRealtime();
                await getSupabase().auth.signOut();
                // full page load on purpose: drops all in-memory data and sockets
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign("/login");
              }}
            >
              Log out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ConnectionIndicator({ testId }: { testId?: string }) {
  const connection = useApp((s) => s.connection);
  const screens = useApp((s) => s.screens);
  const live = connection === "live";
  return (
    <div className="text-xs text-neutral-600" data-testid={testId} data-state={connection}>
      <div className="flex items-center gap-1.5">
        <span className={cn("size-2 rounded-full", live ? "bg-green-600" : "animate-pulse bg-amber-500")} />
        <span className="font-medium">{live ? "Live" : connection === "connecting" ? "Connecting…" : "Reconnecting…"}</span>
      </div>
      {live && (
        <div className="mt-0.5 text-neutral-500">
          {screens} {screens === 1 ? "screen" : "screens"} online
        </div>
      )}
    </div>
  );
}
