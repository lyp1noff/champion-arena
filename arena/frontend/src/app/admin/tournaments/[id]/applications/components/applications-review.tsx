"use client";

import { useMemo, useState } from "react";

import { useTranslations } from "next-intl";

import { Check, History, MoreHorizontal, RotateCcw, Search, Undo2, X } from "lucide-react";
import { toast } from "sonner";

import { ApplicationHistoryDialog } from "@/components/application-history-dialog";
import { ApplicationStatusBadge } from "@/components/application-status-badge";
import { EmptyState } from "@/components/shell/page";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { approveApplication, reviewApplication } from "@/lib/api/applications";
import { APPLICATION_STATUS, ApplicationResponse, ApplicationReviewAction } from "@/lib/interfaces";

/** Mirrors the backend review rules (champion_domain.application_policy). */
const ACTIONS_BY_STATUS: Record<APPLICATION_STATUS, ApplicationReviewAction[]> = {
  pending: ["return", "reject"],
  approved: ["unapprove", "reject"],
  returned: ["reject"],
  rejected: ["reopen"],
  withdrawn: [],
};

const ACTION_ICON = { return: Undo2, reject: X, unapprove: RotateCcw, reopen: RotateCcw };

type StatusFilter = APPLICATION_STATUS | "all";

interface Props {
  tournamentId: number;
  applications: ApplicationResponse[];
  onChanged: () => Promise<void> | void;
}

export default function ApplicationsReview({ tournamentId, applications, onChanged }: Props) {
  const t = useTranslations("AdminApplications");
  const tStatus = useTranslations("Coach.status");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [historyFor, setHistoryFor] = useState<ApplicationResponse | null>(null);
  const [dialog, setDialog] = useState<{ app: ApplicationResponse; action: ApplicationReviewAction } | null>(null);
  const [comment, setComment] = useState("");

  const counts = useMemo(() => {
    const result: Partial<Record<APPLICATION_STATUS, number>> = {};
    for (const app of applications) result[app.status] = (result[app.status] ?? 0) + 1;
    return result;
  }, [applications]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return applications
      .filter((app) => {
        if (statusFilter !== "all" && app.status !== statusFilter) return false;
        if (!needle) return true;
        const text =
          `${app.athlete.last_name} ${app.athlete.first_name} ${app.category.name} ${app.athlete.coaches_last_name?.join(" ")}`.toLowerCase();
        return text.includes(needle);
      })
      .sort(
        (a, b) =>
          a.athlete.last_name.localeCompare(b.athlete.last_name) ||
          a.athlete.first_name.localeCompare(b.athlete.first_name) ||
          a.category.name.localeCompare(b.category.name),
      );
  }, [applications, query, statusFilter]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      setBusy(true);
      await action();
      toast.success(success);
      await onChanged();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("error"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openReview = (app: ApplicationResponse, action: ApplicationReviewAction) => {
    setComment("");
    setDialog({ app, action });
  };

  const confirmReview = async () => {
    if (!dialog) return;
    const ok = await run(
      () => reviewApplication(tournamentId, dialog.app.id, dialog.action, comment),
      t(`done.${dialog.action}`),
    );
    if (ok) setDialog(null);
  };

  const filters: StatusFilter[] = ["pending", "returned", "approved", "rejected", "withdrawn", "all"];
  const filterLabel = (value: StatusFilter) =>
    `${value === "all" ? t("all") : tStatus(value)} (${value === "all" ? applications.length : (counts[value] ?? 0)})`;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
          <SelectTrigger className="sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {filters.map((value) => (
              <SelectItem key={value} value={value}>
                {filterLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative sm:max-w-sm sm:flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t("search")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState>{t("empty")}</EmptyState>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {visible.map((app) => {
            const actions = ACTIONS_BY_STATUS[app.status];
            return (
              <li key={app.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:px-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">
                      {app.athlete.last_name} {app.athlete.first_name}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {app.athlete.coaches_last_name?.join(", ") || "—"}
                    </span>
                  </div>
                  <div className="break-words text-sm">{app.category.name}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ApplicationStatusBadge status={app.status} />
                    <span className="text-xs text-muted-foreground">
                      {app.coach_id ? t("fromCabinet") : t("byAdmin")}
                    </span>
                  </div>
                  {app.comment && <p className="text-sm text-muted-foreground">{app.comment}</p>}
                  {app.review_comment && (
                    <p className="text-sm text-orange-700 dark:text-orange-400">{app.review_comment}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {app.status === "pending" && (
                    <Button
                      size="sm"
                      className="flex-1 sm:flex-none"
                      disabled={busy}
                      onClick={() => run(() => approveApplication(tournamentId, app.id), t("done.approve"))}
                    >
                      <Check className="h-4 w-4" />
                      {t("actions.approve")}
                    </Button>
                  )}
                  {app.status === "pending" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 sm:flex-none"
                      disabled={busy}
                      onClick={() => openReview(app, "return")}
                    >
                      <Undo2 className="h-4 w-4" />
                      {t("actions.returnShort")}
                    </Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={t("moreActions")}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {actions
                        .filter((action) => !(app.status === "pending" && action === "return"))
                        .map((action) => {
                          const Icon = ACTION_ICON[action];
                          return (
                            <DropdownMenuItem
                              key={action}
                              disabled={busy}
                              className={action === "reject" ? "text-destructive focus:text-destructive" : undefined}
                              onSelect={() => openReview(app, action)}
                            >
                              <Icon className="h-4 w-4" />
                              {t(`actions.${action}`)}
                            </DropdownMenuItem>
                          );
                        })}
                      {actions.length > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuItem onSelect={() => setHistoryFor(app)}>
                        <History className="h-4 w-4" />
                        {t("history")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !busy && !open && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{dialog && t(`actions.${dialog.action}`)}</DialogTitle>
            <DialogDescription>
              {dialog &&
                `${dialog.app.athlete.last_name} ${dialog.app.athlete.first_name}, ${dialog.app.category.name}. ${t(`hints.${dialog.action}`)}`}
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            placeholder={dialog?.action === "return" ? t("commentRequired") : t("commentOptional")}
            value={comment}
            maxLength={500}
            onChange={(event) => setComment(event.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setDialog(null)}>
              {t("cancel")}
            </Button>
            <Button
              variant={dialog?.action === "reject" ? "destructive" : "default"}
              disabled={busy || (dialog?.action === "return" && !comment.trim())}
              onClick={confirmReview}
            >
              {dialog && t(`actions.${dialog.action}`)}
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
    </div>
  );
}
