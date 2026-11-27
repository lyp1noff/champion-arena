"use client";

import { type ReactNode, useEffect, useState } from "react";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

import { ChevronLeft } from "lucide-react";

import { getTournamentById } from "@/lib/api/tournaments";
import { cn } from "@/lib/utils";

/** Header shared by every page of one tournament: its name and the section tabs. */
export default function TournamentLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("TournamentNav");
  const params = useParams();
  const pathname = usePathname() ?? "";
  const tournamentId = Number(params?.id);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!tournamentId) return;
    getTournamentById(tournamentId)
      .then((tournament) => setName(tournament.name))
      .catch(() => setName(null));
  }, [tournamentId]);

  const base = `/admin/tournaments/${tournamentId}`;
  const tabs = [
    { href: base, label: t("overview"), exact: true },
    { href: `${base}/applications`, label: t("applications") },
    { href: `${base}/manage`, label: t("brackets") },
    { href: `${base}/timetable`, label: t("timetable") },
    { href: `${base}/reports`, label: t("reports") },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b bg-background">
        <div className="flex h-11 items-center gap-1 px-2 md:px-4 lg:px-6">
          <Link
            href="/admin/tournaments"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={t("allTournaments")}
            title={t("allTournaments")}
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="truncate font-semibold">{name ?? "…"}</span>
        </div>
        <nav className="flex h-11 gap-1 overflow-x-auto px-2 [scrollbar-width:none] md:px-4 lg:px-6">
          {tabs.map((tab) => {
            const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
                  active
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
      {children}
    </div>
  );
}
