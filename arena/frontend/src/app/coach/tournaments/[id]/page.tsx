"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";
import { useParams } from "next/navigation";

import { History, MoreHorizontal, Pencil, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { ApplicationHistoryDialog } from "@/components/application-history-dialog";
import { ApplicationStatusBadge } from "@/components/application-status-badge";
import { SearchSelect } from "@/components/search-select";
import { EmptyState, Page, PageHeader } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { coachApi } from "@/lib/api/coach";
import {
  CoachApplication,
  CoachApplicationStatus,
  CoachAthlete,
  CoachCategory,
  CoachTournament,
} from "@/lib/interfaces";

const EDITABLE: CoachApplicationStatus[] = ["pending", "returned"];
const RESUBMITTABLE: CoachApplicationStatus[] = ["returned", "withdrawn"];

interface AthleteGroup {
  key: number;
  name: string;
  applications: CoachApplication[];
}

export default function CoachTournamentPage() {
  const t = useTranslations("Coach");
  const format = useFormatter();
  const params = useParams();
  const tournamentId = Number(params?.id);

  const [tournament, setTournament] = useState<CoachTournament | null>(null);
  const [applications, setApplications] = useState<CoachApplication[]>([]);
  const [athletes, setAthletes] = useState<CoachAthlete[]>([]);
  const [categories, setCategories] = useState<CoachCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [athleteId, setAthleteId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState<CoachApplication | null>(null);
  const [editCategoryId, setEditCategoryId] = useState<number | null>(null);
  const [editComment, setEditComment] = useState("");
  const [historyFor, setHistoryFor] = useState<CoachApplication | null>(null);

  const loadApplications = useCallback(async () => {
    setApplications(await coachApi.applications(tournamentId));
  }, [tournamentId]);

  useEffect(() => {
    Promise.all([coachApi.tournaments(), coachApi.myAthletes(), coachApi.categories(), loadApplications()])
      .then(([tournaments, myAthletes, allCategories]) => {
        setTournament(tournaments.find((item) => item.id === tournamentId) ?? null);
        setAthletes(myAthletes);
        setCategories(allCategories);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : t("loadError")))
      .finally(() => setLoading(false));
  }, [loadApplications, t, tournamentId]);

  const athleteOptions = useMemo(
    () =>
      athletes
        .filter((athlete) => athlete.birth_date)
        .map((athlete) => ({ value: athlete.id, label: `${athlete.last_name} ${athlete.first_name}` })),
    [athletes],
  );
  const missingBirthDate = athletes.length - athleteOptions.length;
  const categoryOptions = useMemo(() => categories.map((c) => ({ value: c.id, label: c.name })), [categories]);
  const open = tournament?.registration_open ?? false;

  const groups = useMemo<AthleteGroup[]>(() => {
    const byAthlete = new Map<number, AthleteGroup>();
    for (const application of applications) {
      const key = application.athlete.id;
      const group = byAthlete.get(key) ?? {
        key,
        name: `${application.athlete.last_name} ${application.athlete.first_name}`,
        applications: [],
      };
      group.applications.push(application);
      byAthlete.set(key, group);
    }
    return [...byAthlete.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [applications]);

  const needsAttention = applications.filter((application) => application.status === "returned").length;

  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      setBusy(true);
      await action();
      toast.success(success);
      await loadApplications();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("saveError"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!athleteId || !categoryId) return;
    const ok = await run(
      () =>
        coachApi.submitApplication(tournamentId, {
          athlete_id: athleteId,
          category_id: categoryId,
          comment: comment.trim() || undefined,
        }),
      t("applications.submitted"),
    );
    // Keep the athlete selected: coaches usually enter several categories for the same child.
    if (ok) {
      setCategoryId(null);
      setComment("");
    }
  };

  const openEdit = (application: CoachApplication) => {
    setEditing(application);
    setEditCategoryId(application.category.id);
    setEditComment(application.comment ?? "");
  };

  const saveEdit = async () => {
    if (!editing || !editCategoryId) return;
    const ok = await run(
      () =>
        coachApi.updateApplication(editing.id, {
          category_id: editCategoryId,
          comment: editComment.trim() || null,
        }),
      editing.status === "returned" ? t("applications.resubmitted") : t("applications.saved"),
    );
    if (ok) setEditing(null);
  };

  const formatDate = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });

  if (loading) {
    return (
      <Page className="max-w-4xl">
        <EmptyState>{t("loading")}</EmptyState>
      </Page>
    );
  }

  const title = tournament?.name ?? t("tournaments.unknown");

  return (
    <Page className="max-w-4xl">
      <PageHeader
        breadcrumbs={[{ label: t("tournaments.title"), href: "/coach" }, { label: title }]}
        title={title}
        meta={
          open ? <Badge>{t("tournaments.open")}</Badge> : <Badge variant="secondary">{t("tournaments.closed")}</Badge>
        }
        description={
          tournament && (
            <>
              {formatDate(tournament.start_date)}
              {tournament.location ? ` · ${tournament.location}` : ""}
              {open && tournament.registration_end_date && (
                <div>{t("tournaments.registrationUntil", { date: formatDate(tournament.registration_end_date) })}</div>
              )}
            </>
          )
        }
      />

      {open ? (
        <section className="mb-8 space-y-4 rounded-lg border bg-card p-4">
          <div>
            <h2 className="font-medium">{t("applications.newTitle")}</h2>
            {missingBirthDate > 0 && (
              <p className="text-sm text-muted-foreground">
                {t("applications.missingBirthDate", { count: missingBirthDate })}
              </p>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>{t("applications.athlete")}</Label>
              <SearchSelect
                options={athleteOptions}
                value={athleteId}
                onChange={setAthleteId}
                placeholder={t("applications.selectAthlete")}
                searchPlaceholder={t("applications.search")}
                emptyText={t("applications.noAthletes")}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>{t("applications.category")}</Label>
              <SearchSelect
                options={categoryOptions}
                value={categoryId}
                onChange={setCategoryId}
                placeholder={t("applications.selectCategory")}
                searchPlaceholder={t("applications.search")}
                emptyText={t("applications.noCategories")}
              />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="new-comment">{t("applications.comment")}</Label>
              <Input
                id="new-comment"
                placeholder={t("applications.commentPlaceholder")}
                value={comment}
                maxLength={500}
                onChange={(event) => setComment(event.target.value)}
              />
            </div>
          </div>
          <Button className="w-full md:w-auto" disabled={busy || !athleteId || !categoryId} onClick={submit}>
            {t("applications.submit")}
          </Button>
        </section>
      ) : (
        <p className="mb-8 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          {t("applications.closedHint")}
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {t("applications.listTitle")} <span className="text-muted-foreground">({applications.length})</span>
        </h2>
        {needsAttention > 0 && (
          <span className="text-sm text-orange-700 dark:text-orange-400">
            {t("applications.needsAttention", { count: needsAttention })}
          </span>
        )}
      </div>

      {groups.length === 0 ? (
        <EmptyState>{t("applications.empty")}</EmptyState>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <section key={group.key} className="overflow-hidden rounded-lg border bg-card">
              <h3 className="border-b bg-muted/40 px-4 py-2 font-medium">{group.name}</h3>
              <ul className="divide-y">
                {group.applications.map((application) => {
                  const canEdit = open && application.is_mine && EDITABLE.includes(application.status);
                  const canResubmit = open && application.is_mine && RESUBMITTABLE.includes(application.status);
                  return (
                    <li key={application.id} className="flex gap-2 px-4 py-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="break-words text-sm">{application.category.name}</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <ApplicationStatusBadge status={application.status} />
                          {!application.is_mine && (
                            <span className="text-xs text-muted-foreground">{t("applications.byAdmin")}</span>
                          )}
                        </div>
                        {application.review_comment && (
                          <p className="rounded-md bg-orange-500/10 px-2 py-1 text-sm text-orange-800 dark:text-orange-300">
                            <span className="font-medium">{t("applications.reviewComment")}:</span>{" "}
                            {application.review_comment}
                          </p>
                        )}
                        {application.comment && <p className="text-sm text-muted-foreground">{application.comment}</p>}
                        {application.status === "returned" && canEdit && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => openEdit(application)}>
                            <Pencil className="h-4 w-4" />
                            {t("applications.fix")}
                          </Button>
                        )}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0"
                            aria-label={t("applications.actions")}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canEdit && (
                            <DropdownMenuItem disabled={busy} onSelect={() => openEdit(application)}>
                              <Pencil className="h-4 w-4" />
                              {t("applications.edit")}
                            </DropdownMenuItem>
                          )}
                          {canResubmit && (
                            <DropdownMenuItem
                              disabled={busy}
                              onSelect={() =>
                                run(() => coachApi.resubmitApplication(application.id), t("applications.resubmitted"))
                              }
                            >
                              <RotateCcw className="h-4 w-4" />
                              {t("applications.resubmit")}
                            </DropdownMenuItem>
                          )}
                          {canEdit && (
                            <DropdownMenuItem
                              disabled={busy}
                              className="text-destructive focus:text-destructive"
                              onSelect={() =>
                                run(() => coachApi.withdrawApplication(application.id), t("applications.withdrawn"))
                              }
                            >
                              <Undo2 className="h-4 w-4" />
                              {t("applications.withdraw")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => setHistoryFor(application)}>
                            <History className="h-4 w-4" />
                            {t("applications.history")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(value) => !busy && !value && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("applications.editTitle")}</DialogTitle>
            <DialogDescription>
              {editing &&
                `${editing.athlete.last_name} ${editing.athlete.first_name}` +
                  (editing.status === "returned" ? ` — ${t("applications.editResubmitHint")}` : "")}
            </DialogDescription>
          </DialogHeader>
          {editing?.review_comment && (
            <p className="rounded-md bg-orange-500/10 px-3 py-2 text-sm text-orange-800 dark:text-orange-300">
              <span className="font-medium">{t("applications.reviewComment")}:</span> {editing.review_comment}
            </p>
          )}
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>{t("applications.category")}</Label>
              <SearchSelect
                options={categoryOptions}
                value={editCategoryId}
                onChange={setEditCategoryId}
                placeholder={t("applications.selectCategory")}
                searchPlaceholder={t("applications.search")}
                emptyText={t("applications.noCategories")}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-comment">{t("applications.comment")}</Label>
              <Input
                id="edit-comment"
                value={editComment}
                maxLength={500}
                onChange={(event) => setEditComment(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setEditing(null)}>
              {t("cancel")}
            </Button>
            <Button disabled={busy || !editCategoryId} onClick={saveEdit}>
              {editing?.status === "returned" ? t("applications.saveAndResubmit") : t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ApplicationHistoryDialog
        open={historyFor !== null}
        onOpenChange={(value) => !value && setHistoryFor(null)}
        title={
          historyFor
            ? `${historyFor.athlete.last_name} ${historyFor.athlete.first_name} · ${historyFor.category.name}`
            : ""
        }
        events={historyFor?.events ?? []}
      />
    </Page>
  );
}
