"use client";

import { useEffect, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";

import { CalendarDays, ChevronRight, MapPin } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, Page, PageHeader } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";

import { coachApi } from "@/lib/api/coach";
import { CoachTournament } from "@/lib/interfaces";

export default function CoachTournamentsPage() {
  const t = useTranslations("Coach");
  const format = useFormatter();
  const [tournaments, setTournaments] = useState<CoachTournament[] | null>(null);

  useEffect(() => {
    coachApi
      .tournaments()
      .then(setTournaments)
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : t("loadError"));
        setTournaments([]);
      });
  }, [t]);

  const formatDate = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });

  return (
    <Page className="max-w-4xl">
      <PageHeader title={t("tournaments.title")} description={t("tournaments.description")} />

      {tournaments === null ? (
        <EmptyState>{t("loading")}</EmptyState>
      ) : tournaments.length === 0 ? (
        <EmptyState>{t("tournaments.empty")}</EmptyState>
      ) : (
        <div className="divide-y overflow-hidden rounded-lg border bg-card">
          {tournaments.map((tournament) => (
            <Link
              key={tournament.id}
              href={`/coach/tournaments/${tournament.id}`}
              className="flex items-center gap-3 p-4 transition-colors hover:bg-accent/50"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{tournament.name}</span>
                  {tournament.registration_open ? (
                    <Badge>{t("tournaments.open")}</Badge>
                  ) : (
                    <Badge variant="secondary">{t("tournaments.closed")}</Badge>
                  )}
                </div>
                <div className="flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-4">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    {formatDate(tournament.start_date)}
                  </span>
                  {tournament.location && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tournament.location}</span>
                    </span>
                  )}
                </div>
                <div className="text-sm">
                  {tournament.registration_open && tournament.registration_end_date && (
                    <span className="text-muted-foreground">
                      {t("tournaments.registrationUntil", { date: formatDate(tournament.registration_end_date) })}
                      {" · "}
                    </span>
                  )}
                  {t("tournaments.myApplications", { count: tournament.my_applications })}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}
