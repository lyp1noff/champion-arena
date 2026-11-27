"use client";

import { type ReactNode, useState } from "react";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useLogout } from "@/hooks/use-logout";
import { LogOut, type LucideIcon, Menu, Trophy, UserCog, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import { cn } from "@/lib/utils";

export type ShellVariant = "admin" | "coach";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Extra path prefixes that keep the item active (e.g. nested pages). */
  match: string[];
}

function useNavItems(variant: ShellVariant): NavItem[] {
  const t = useTranslations("Shell");
  if (variant === "coach") {
    return [
      { href: "/coach", label: t("tournaments"), icon: Trophy, match: ["/coach/tournaments"] },
      { href: "/coach/athletes", label: t("myAthletes"), icon: Users, match: [] },
    ];
  }
  return [
    { href: "/admin/tournaments", label: t("tournaments"), icon: Trophy, match: [] },
    { href: "/admin/athletes", label: t("athletes"), icon: Users, match: [] },
    { href: "/admin/coaches", label: t("coaches"), icon: UserCog, match: [] },
  ];
}

function isActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.href) return true;
  // "/coach" is the cabinet root: only exact match, otherwise every coach page would light it up.
  if (item.href !== "/coach" && pathname.startsWith(`${item.href}/`)) return true;
  return item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname() ?? "";
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AccountBlock({ username }: { username: string }) {
  const t = useTranslations("Shell");
  const logout = useLogout();
  return (
    <div className="space-y-2 border-t pt-4">
      <div className="px-3 text-sm">
        <div className="truncate font-medium">{username}</div>
      </div>
      <Button variant="ghost" className="w-full justify-start gap-3 px-3 text-muted-foreground" onClick={logout}>
        <LogOut className="h-4 w-4" />
        {t("logout")}
      </Button>
    </div>
  );
}

interface AppShellProps {
  variant: ShellVariant;
  username: string;
  children: ReactNode;
}

/**
 * Logged-in area frame: sidebar on desktop, a sticky bar with a slide-out menu on phones.
 * Pages render their own padding (see `Page`) so full-height workspaces can opt out of it.
 */
export function AppShell({ variant, username, children }: AppShellProps) {
  const t = useTranslations("Shell");
  const items = useNavItems(variant);
  const pathname = usePathname() ?? "";
  const [menuOpen, setMenuOpen] = useState(false);
  const roleLabel = variant === "coach" ? t("coachArea") : t("adminArea");
  const current = items.find((item) => isActive(pathname, item));

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="sticky top-0 hidden h-[calc(100dvh-4rem)] w-56 shrink-0 flex-col justify-between border-r p-4 lg:flex">
        <div className="space-y-4">
          <div className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{roleLabel}</div>
          <NavLinks items={items} />
        </div>
        <AccountBlock username={username} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b bg-background/95 px-2 backdrop-blur lg:hidden">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("menu")}>
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col justify-between p-4">
              <div className="space-y-4">
                <SheetTitle className="px-3 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {roleLabel}
                </SheetTitle>
                <SheetDescription className="sr-only">{t("menu")}</SheetDescription>
                <NavLinks items={items} onNavigate={() => setMenuOpen(false)} />
              </div>
              <AccountBlock username={username} />
            </SheetContent>
          </Sheet>
          <span className="truncate text-sm font-medium">{current?.label ?? roleLabel}</span>
        </div>

        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
