"use client";

import { useCallback, useEffect, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";
import { useParams } from "next/navigation";

import { CheckCheck, Lock, Plus } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, Page, PageHeader } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { getCoaches } from "@/lib/api/api";
import { approveAllApplications, clearBootstrapLock, getApplications } from "@/lib/api/applications";
import { getAllAthletes } from "@/lib/api/athletes";
import { getCategories } from "@/lib/api/categories";
import { getTournamentById } from "@/lib/api/tournaments";
import { ApplicationResponse, Athlete, Category, Coach, Tournament } from "@/lib/interfaces";

import { AddApplicationDialog } from "./components/add-application-dialog";
import ApplicationsReview from "./components/applications-review";

export default function ApplicationsPage() {
  const t = useTranslations("AdminApplications");
  const format = useFormatter();
  const params = useParams();
  const tournamentId = Number(params?.id);

  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [applications, setApplications] = useState<ApplicationResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadApplications = useCallback(async () => {
    try {
      setApplications(await getApplications(tournamentId));
    } catch {
      toast.error(t("loadError"));
    }
  }, [t, tournamentId]);

  useEffect(() => {
    Promise.all([getCoaches(), getAllAthletes(), getCategories(), getTournamentById(tournamentId), loadApplications()])
      .then(([coaches, athletes, categories, tournament]) => {
        setTournament(tournament);
        setCoaches(coaches);
        setAthletes(athletes);
        setCategories(categories);
      })
      .catch(() => toast.error(t("loadError")))
      .finally(() => setLoading(false));
  }, [loadApplications, t, tournamentId]);

  const pendingCount = applications.filter((app) => app.status === "pending").length;

  const unlock = async () => {
    try {
      setTournament(await clearBootstrapLock(tournamentId));
      toast.success(t("lock.reopened"));
    } catch {
      toast.error(t("error"));
    }
  };

  const approveAll = async () => {
    try {
      setBusy(true);
      const result: { approved?: number; skipped?: number } = await approveAllApplications(tournamentId);
      if (result.skipped) toast.warning(t("approveAll.skipped", { count: result.skipped }));
      else toast.success(t("approveAll.done"));
      setApproveAllOpen(false);
      await loadApplications();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Button variant="outline" disabled={loading || pendingCount === 0} onClick={() => setApproveAllOpen(true)}>
              <CheckCheck className="h-4 w-4" />
              {t("approveAll.button", { count: pendingCount })}
            </Button>
            <Button disabled={loading} onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              {t("add.button")}
            </Button>
          </>
        }
      />

      {tournament?.bootstrapped_at && (
        <div className="mb-6 flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              {t("lock.message", {
                date: format.dateTime(new Date(tournament.bootstrapped_at), { dateStyle: "short", timeStyle: "short" }),
              })}
            </span>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={unlock}>
            {t("lock.reopen")}
          </Button>
        </div>
      )}

      {loading ? (
        <EmptyState>{t("loading")}</EmptyState>
      ) : (
        <ApplicationsReview tournamentId={tournamentId} applications={applications} onChanged={loadApplications} />
      )}

      <AddApplicationDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        tournamentId={tournamentId}
        coaches={coaches}
        athletes={athletes}
        categories={categories}
        onAthleteCreated={(athlete) => setAthletes((current) => [...current, athlete])}
        onSubmitted={loadApplications}
      />

      <Dialog open={approveAllOpen} onOpenChange={(value) => !busy && setApproveAllOpen(value)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("approveAll.title")}</DialogTitle>
            <DialogDescription>{t("approveAll.description", { count: pendingCount })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setApproveAllOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={busy} onClick={approveAll}>
              {t("approveAll.confirm", { count: pendingCount })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
