"use client";

import { Fragment, useMemo, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";

import { Check, History, RotateCcw, Undo2, X } from "lucide-react";
import { toast } from "sonner";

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { approveApplication, reviewApplication } from "@/lib/api/applications";
import { APPLICATION_STATUS, ApplicationResponse, ApplicationReviewAction } from "@/lib/interfaces";

const STATUS_VARIANT: Record<APPLICATION_STATUS, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "secondary",
  approved: "default",
  returned: "destructive",
  rejected: "destructive",
  withdrawn: "outline",
};

/** Mirrors the backend review rules (champion_domain.application_policy). */
const ACTIONS_BY_STATUS: Record<APPLICATION_STATUS, ApplicationReviewAction[]> = {
  pending: ["return", "reject"],
  approved: ["unapprove", "reject"],
  returned: ["reject"],
  rejected: ["reopen"],
  withdrawn: [],
};

const ACTION_ICON = { return: Undo2, reject: X, unapprove: RotateCcw, reopen: RotateCcw };

interface Props {
  tournamentId: number;
  applications: ApplicationResponse[];
  onChanged: () => Promise<void> | void;
}

export default function ApplicationsReview({ tournamentId, applications, onChanged }: Props) {
  const t = useTranslations("AdminApplications");
  const tc = useTranslations("Coach");
  const format = useFormatter();
  const [statusFilter, setStatusFilter] = useState<APPLICATION_STATUS | "all">("pending");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState<number | null>(null);
  const [dialog, setDialog] = useState<{ app: ApplicationResponse; action: ApplicationReviewAction } | null>(null);
  const [comment, setComment] = useState("");

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const app of applications) result[app.status] = (result[app.status] ?? 0) + 1;
    return result;
  }, [applications]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (!needle) return true;
      const text =
        `${app.athlete.last_name} ${app.athlete.first_name} ${app.category.name} ${app.athlete.coaches_last_name?.join(" ")}`.toLowerCase();
      return text.includes(needle);
    });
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

  const confirmReview = async () => {
    if (!dialog) return;
    const ok = await run(
      () => reviewApplication(tournamentId, dialog.app.id, dialog.action, comment),
      t(`done.${dialog.action}`),
    );
    if (ok) setDialog(null);
  };

  const formatDateTime = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "short" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">{t("title")}</h2>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              {t("all")} ({applications.length})
            </SelectItem>
            {Object.values(APPLICATION_STATUS).map((status) => (
              <SelectItem key={status} value={status}>
                {tc(`status.${status}`)} ({counts[status] ?? 0})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          className="max-w-xs"
          placeholder={t("search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("athlete")}</TableHead>
              <TableHead>{t("coaches")}</TableHead>
              <TableHead>{t("category")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              <TableHead>{t("comments")}</TableHead>
              <TableHead className="w-44" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-20 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              visible.map((app) => (
                <Fragment key={app.id}>
                  <TableRow>
                    <TableCell className="font-medium">
                      {app.athlete.last_name} {app.athlete.first_name}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {app.athlete.coaches_last_name?.join(", ") || "—"}
                    </TableCell>
                    <TableCell>{app.category.name}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[app.status]}>{tc(`status.${app.status}`)}</Badge>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {app.coach_id ? t("fromCabinet") : t("byAdmin")}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-xs text-sm">
                      {app.comment && <div>{app.comment}</div>}
                      {app.review_comment && <div className="text-destructive">{app.review_comment}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {app.status === "pending" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={busy}
                            title={t("actions.approve")}
                            aria-label={t("actions.approve")}
                            onClick={() => run(() => approveApplication(tournamentId, app.id), t("done.approve"))}
                          >
                            <Check className="h-4 w-4 text-green-600" />
                          </Button>
                        )}
                        {ACTIONS_BY_STATUS[app.status].map((action) => {
                          const Icon = ACTION_ICON[action];
                          return (
                            <Button
                              key={action}
                              variant="ghost"
                              size="icon"
                              disabled={busy}
                              title={t(`actions.${action}`)}
                              aria-label={t(`actions.${action}`)}
                              onClick={() => {
                                setComment("");
                                setDialog({ app, action });
                              }}
                            >
                              <Icon className={action === "reject" ? "h-4 w-4 text-destructive" : "h-4 w-4"} />
                            </Button>
                          );
                        })}
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t("history")}
                          aria-label={t("history")}
                          onClick={() => setHistoryOpen(historyOpen === app.id ? null : app.id)}
                        >
                          <History className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {historyOpen === app.id && (
                    <TableRow>
                      <TableCell colSpan={6} className="bg-muted/40">
                        {app.events.length === 0 ? (
                          <span className="text-sm text-muted-foreground">{t("noHistory")}</span>
                        ) : (
                          <ul className="space-y-1 text-sm">
                            {app.events.map((event, index) => (
                              <li key={index}>
                                <span className="text-muted-foreground">{formatDateTime(event.created_at)}</span>{" "}
                                <span className="font-medium">{event.actor}</span>: {tc(`action.${event.action}`)}
                                {event.comment ? ` — ${event.comment}` : ""}
                              </li>
                            ))}
                          </ul>
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </div>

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
    </div>
  );
}
