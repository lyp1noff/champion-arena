"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useParams } from "next/navigation";

import { History, Pencil, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { SearchSelect } from "@/components/search-select";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { coachApi } from "@/lib/api/coach";
import {
  CoachApplication,
  CoachApplicationStatus,
  CoachAthlete,
  CoachCategory,
  CoachTournament,
} from "@/lib/interfaces";

const STATUS_VARIANT: Record<CoachApplicationStatus, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "secondary",
  approved: "default",
  returned: "destructive",
  rejected: "destructive",
  withdrawn: "outline",
};

const EDITABLE: CoachApplicationStatus[] = ["pending", "returned"];
const RESUBMITTABLE: CoachApplicationStatus[] = ["returned", "withdrawn"];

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
  const [historyOpen, setHistoryOpen] = useState<number | null>(null);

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
  const categoryOptions = useMemo(() => categories.map((c) => ({ value: c.id, label: c.name })), [categories]);
  const open = tournament?.registration_open ?? false;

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

  const formatDateTime = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "short" });

  if (loading) return <main className="container mx-auto py-8 text-muted-foreground">{t("loading")}</main>;

  return (
    <main className="container mx-auto max-w-5xl py-8">
      <Link href="/coach" className="mb-2 inline-block text-sm text-muted-foreground hover:underline">
        {t("back")}
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{tournament?.name ?? t("tournaments.unknown")}</h1>
        {open ? <Badge>{t("tournaments.open")}</Badge> : <Badge variant="secondary">{t("tournaments.closed")}</Badge>}
      </div>

      {open ? (
        <div className="mb-8 rounded-lg border bg-card p-4">
          <h2 className="mb-1 font-semibold">{t("applications.newTitle")}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t("applications.newHint")}</p>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
            <SearchSelect
              options={athleteOptions}
              value={athleteId}
              onChange={setAthleteId}
              placeholder={t("applications.selectAthlete")}
              searchPlaceholder={t("applications.search")}
              emptyText={t("applications.noAthletes")}
            />
            <SearchSelect
              options={categoryOptions}
              value={categoryId}
              onChange={setCategoryId}
              placeholder={t("applications.selectCategory")}
              searchPlaceholder={t("applications.search")}
              emptyText={t("applications.noCategories")}
            />
            <Input
              placeholder={t("applications.commentPlaceholder")}
              value={comment}
              maxLength={500}
              onChange={(event) => setComment(event.target.value)}
            />
            <Button disabled={busy || !athleteId || !categoryId} onClick={submit}>
              {t("applications.submit")}
            </Button>
          </div>
        </div>
      ) : (
        <p className="mb-8 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          {t("applications.closedHint")}
        </p>
      )}

      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("athletes.name")}</TableHead>
              <TableHead>{t("applications.category")}</TableHead>
              <TableHead>{t("applications.status")}</TableHead>
              <TableHead>{t("applications.comments")}</TableHead>
              <TableHead className="w-36 text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {applications.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-20 text-center text-muted-foreground">
                  {t("applications.empty")}
                </TableCell>
              </TableRow>
            ) : (
              applications.map((application) => {
                const canEdit = open && application.is_mine && EDITABLE.includes(application.status);
                const canResubmit = open && application.is_mine && RESUBMITTABLE.includes(application.status);
                return (
                  <Fragment key={application.id}>
                    <TableRow>
                      <TableCell className="font-medium">
                        {application.athlete.last_name} {application.athlete.first_name}
                      </TableCell>
                      <TableCell>{application.category.name}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[application.status]}>{t(`status.${application.status}`)}</Badge>
                        {!application.is_mine && (
                          <div className="mt-1 text-xs text-muted-foreground">{t("applications.byAdmin")}</div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs text-sm">
                        {application.review_comment && (
                          <div className="text-destructive">
                            {t("applications.reviewComment")}: {application.review_comment}
                          </div>
                        )}
                        {application.comment && <div className="text-muted-foreground">{application.comment}</div>}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={busy}
                              title={t("applications.edit")}
                              aria-label={t("applications.edit")}
                              onClick={() => openEdit(application)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          )}
                          {canResubmit && (
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={busy}
                              title={t("applications.resubmit")}
                              aria-label={t("applications.resubmit")}
                              onClick={() =>
                                run(() => coachApi.resubmitApplication(application.id), t("applications.resubmitted"))
                              }
                            >
                              <RotateCcw className="h-4 w-4" />
                            </Button>
                          )}
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={busy}
                              title={t("applications.withdraw")}
                              aria-label={t("applications.withdraw")}
                              onClick={() =>
                                run(() => coachApi.withdrawApplication(application.id), t("applications.withdrawn"))
                              }
                            >
                              <Undo2 className="h-4 w-4 text-destructive" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t("applications.history")}
                            aria-label={t("applications.history")}
                            onClick={() => setHistoryOpen(historyOpen === application.id ? null : application.id)}
                          >
                            <History className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {historyOpen === application.id && (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-muted/40">
                          <ul className="space-y-1 text-sm">
                            {application.events.map((event, index) => (
                              <li key={index}>
                                <span className="text-muted-foreground">{formatDateTime(event.created_at)}</span>{" "}
                                <span className="font-medium">{event.actor}</span>: {t(`action.${event.action}`)}
                                {event.comment ? ` — ${event.comment}` : ""}
                              </li>
                            ))}
                          </ul>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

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
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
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
            <div className="grid gap-2">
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
    </main>
  );
}
