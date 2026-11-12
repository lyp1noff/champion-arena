"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { getCoaches } from "@/lib/api/api";
import { clearBootstrapLock } from "@/lib/api/applications";
import { getAllAthletes } from "@/lib/api/athletes";
import { getCategories } from "@/lib/api/categories";
import { getTournamentById } from "@/lib/api/tournaments";
import { Athlete, Category, Coach, Tournament } from "@/lib/interfaces";

import SubmitApplication from "./components/submit-application";

export default function Page() {
  const params = useParams();
  const tournamentId = Number(params?.id);

  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const t = useTranslations("AdminApplications");

  useEffect(() => {
    Promise.all([getCoaches(), getAllAthletes(), getCategories(), getTournamentById(tournamentId)])
      .then(([coaches, athletes, categories, tournament]) => {
        setTournament(tournament);
        setCoaches(coaches);
        setAthletes(athletes);
        setCategories(categories);
      })
      .catch(() => toast.error("Failed to load application data"))
      .finally(() => setLoading(false));
  }, [tournamentId]);

  const unlock = async () => {
    try {
      setTournament(await clearBootstrapLock(tournamentId));
      toast.success(t("lock.reopened"));
    } catch {
      toast.error(t("error"));
    }
  };

  if (loading) return <p className="text-muted-foreground">Loading...</p>;

  return (
    <div className="container py-6">
      {tournament?.bootstrapped_at && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm">
          <span>{t("lock.message", { date: new Date(tournament.bootstrapped_at).toLocaleString() })}</span>
          <Button variant="outline" size="sm" onClick={unlock}>
            {t("lock.reopen")}
          </Button>
        </div>
      )}
      <SubmitApplication tournamentId={tournamentId} coaches={coaches} athletes={athletes} categories={categories} />
    </div>
  );
}
