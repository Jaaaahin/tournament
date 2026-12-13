"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Trophy,
  Upload,
  ClipboardCheck,
  Table2,
  Calendar,
  Shield,
  LogOut,
  Users,
  TrendingUp,
  Gavel,
  UserCircle2,
} from "lucide-react";
import { AdminAuthModal } from "./AdminAuthModal";

export function Navbar() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  const [managerTeam, setManagerTeam] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  useEffect(() => {
    checkAdminStatus();
  }, []);

  async function checkAdminStatus() {
    try {
      const [res, mgrRes] = await Promise.all([
        fetch("/api/auth", { cache: "no-store" }),
        fetch("/api/manager-auth", { cache: "no-store" }),
      ]);
      const data = res.ok ? await res.json() : { isAdmin: false };
      setIsAdmin(Boolean(data.isAdmin));
      if (mgrRes.ok) {
        const mgr = await mgrRes.json();
        setManagerTeam(mgr.managerTeam || null);
      }
    } catch {
      setIsAdmin(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      setIsAdmin(false);
      window.location.reload();
    } catch {
      // Ignore
    }
  }

  const publicNavItems = [
    {
      href: "/table",
      label: "Points Table",
      shortLabel: "Table",
      icon: Table2,
      active: pathname.startsWith("/table"),
    },
    {
      href: "/fixtures",
      label: "Fixtures",
      shortLabel: "Fixtures",
      icon: Calendar,
      active: pathname.startsWith("/fixtures"),
    },
    {
      href: "/squads",
      label: "Squads",
      shortLabel: "Squads",
      icon: Users,
      active: pathname.startsWith("/squads"),
    },
    {
      href: "/bidding",
      label: "Bidding",
      shortLabel: "Bidding",
      icon: Gavel,
      active: pathname.startsWith("/bidding"),
    },
    {
      href: "/roadmap",
      label: "Roadmap",
      shortLabel: "Roadmap",
      icon: TrendingUp,
      active: pathname.startsWith("/roadmap"),
    },
  ];

  const adminNavItems = [
    {
      href: "/admin",
      label: "Admin Panel",
      shortLabel: "Admin",
      icon: Shield,
      active: pathname.startsWith("/admin"),
    },
    {
      href: "/upload",
      label: "Upload Screenshot",
      shortLabel: "Upload",
      icon: Upload,
      active: pathname.startsWith("/upload"),
    },
    {
      href: "/review",
      label: "Review Data",
      shortLabel: "Review",
      icon: ClipboardCheck,
      active: pathname.startsWith("/review"),
    },
  ];

  const desktopNavItems = isAdmin
    ? [...publicNavItems, ...adminNavItems]
    : publicNavItems;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070d18]/90 backdrop-blur-xl shadow-lg shadow-black/50">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/25 via-teal-500/15 to-amber-500/20 border border-emerald-400/40 text-emerald-300 shadow-[0_0_18px_-3px_rgba(16,185,129,0.4)] group-hover:scale-105 transition-transform duration-200">
              <Trophy className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-300 drop-shadow-[0_0_6px_rgba(16,185,129,0.7)]" />
            </div>
            <div>
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-white flex items-center gap-1.5">
                Blunders
                <span className="bg-gradient-to-r from-emerald-400 to-amber-300 bg-clip-text text-transparent">
                  liga
                </span>
                {isAdmin ? (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-300">
                    Admin
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-800/90 border border-slate-700/80 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400">
                    Viewer
                  </span>
                )}
              </span>
              <p className="text-[9px] font-semibold tracking-widest text-slate-400 uppercase hidden sm:block">
                Official Tournament Tracker
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {/* Desktop Navigation */}
            <nav
              aria-label="Primary Navigation"
              className="hidden md:flex items-center gap-0.5 p-1 rounded-2xl bg-[#0d1524] border border-slate-800/90"
            >
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1 lg:gap-1.5 whitespace-nowrap rounded-xl px-2 lg:px-2.5 xl:px-3 py-1.5 text-[11px] lg:text-xs font-bold transition-all duration-200 ${
                      item.active
                        ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/25"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/70"
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        item.active ? "text-slate-950" : "text-slate-400"
                      }`}
                    />
                    <span className="hidden xl:inline">{item.label}</span>
                    <span className="xl:hidden">{item.shortLabel}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Individual Manager Account Pill */}
            <Link
              href="/account"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition ${
                pathname.startsWith("/account")
                  ? "border-sky-400 bg-sky-500 text-slate-950 shadow"
                  : managerTeam
                  ? "border-sky-400/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                  : "border-slate-700 bg-slate-900/80 text-slate-200 hover:border-sky-400/50 hover:text-white"
              }`}
              title="Individual Manager Account"
            >
              <UserCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[90px] sm:max-w-[120px] truncate">
                {managerTeam ? managerTeam : "Account"}
              </span>
            </Link>

            {/* Admin Login / Logout Button */}
            {isAdmin ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-rose-300 hover:bg-rose-900/60 transition cursor-pointer"
                title="লগআউট"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span>লগআউট</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>লগইন</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Admin Quick-Action Strip (keeps bottom nav strictly at 5 ergonomic tabs) */}
        {isAdmin && (
          <div className="md:hidden border-t border-emerald-500/20 bg-emerald-950/30 px-3 py-1.5">
            <div className="flex items-center justify-between gap-2 max-w-6xl mx-auto">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300/80">
                Admin Tools
              </span>
              <div className="flex items-center gap-1.5">
                {adminNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        item.active
                          ? "bg-emerald-500 text-slate-950 shadow-sm"
                          : "bg-[#0d1524] border border-slate-700/80 text-slate-200 hover:border-emerald-400/50"
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{item.shortLabel}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ── MOBILE 5-TAB THUMB-ZONE BOTTOM NAVIGATION BAR ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 block md:hidden bg-[#080f1c]/95 backdrop-blur-2xl border-t border-slate-800/90 pb-safe shadow-[0_-10px_28px_rgba(0,0,0,0.75)]">
        <nav
          aria-label="Mobile Navigation"
          className="grid grid-cols-5 items-center px-1.5 pt-1.5 pb-1 w-full"
        >
          {publicNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.active;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
                  isActive
                    ? "text-emerald-400 font-extrabold"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <div
                  className={`p-1.5 rounded-xl transition-all ${
                    isActive
                      ? "bg-emerald-500/20 border border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                      : "border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span className="text-[10px] mt-0.5 leading-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      <AdminAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setIsAdmin(true);
          window.location.reload();
        }}
      />
    </>
  );
}
