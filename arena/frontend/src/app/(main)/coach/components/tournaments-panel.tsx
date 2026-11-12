"use client";

import { useEffect, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";

import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";

import { coachApi } from "@/lib/api/coach";
import { CoachTournament } from "@/lib/interfaces";

export function TournamentsPanel() {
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

  if (tournaments === null) return <p className="text-muted-foreground">{t("loading")}</p>;
  if (tournaments.length === 0) return <p className="text-muted-foreground">{t("tournaments.empty")}</p>;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {tournaments.map((tournament) => (
        <Link
          key={tournament.id}
          href={`/coach/tournaments/${tournament.id}`}
          className="rounded-lg border bg-card p-4 transition-colors hover:bg-accent"
        >
          <div className="mb-2 flex items-start justify-between gap-2">
            <h3 className="font-semibold">{tournament.name}</h3>
            {tournament.registration_open ? (
              <Badge>{t("tournaments.open")}</Badge>
            ) : (
              <Badge variant="secondary">{t("tournaments.closed")}</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {formatDate(tournament.start_date)} · {tournament.location}
          </p>
          {tournament.registration_end_date && (
            <p className="text-sm text-muted-foreground">
              {t("tournaments.registrationUntil", { date: formatDate(tournament.registration_end_date) })}
            </p>
          )}
          <p className="mt-2 text-sm">{t("tournaments.myApplications", { count: tournament.my_applications })}</p>
        </Link>
      ))}
    </div>
  );
}
