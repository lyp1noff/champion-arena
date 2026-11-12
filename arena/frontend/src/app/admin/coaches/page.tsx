"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";

import { Copy, KeyRound, Link2, Pencil, Plus, Power, Trash2 } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  createCoach,
  createCoachAccount,
  createCoachAccountLink,
  deleteCoach,
  getCoaches,
  setCoachAccountActive,
  updateCoach,
} from "@/lib/api/api";
import { Coach, PasswordLink } from "@/lib/interfaces";

function coachName(coach: Coach): string {
  return `${coach.last_name} ${coach.first_name}`.trim();
}

function passwordLinkUrl(token: string): string {
  // Fragment, not query: the token must not end up in server or proxy logs.
  return `${window.location.origin}/set-password#token=${encodeURIComponent(token)}`;
}

export default function CoachesPage() {
  const t = useTranslations("AdminCoaches");
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCoach, setEditingCoach] = useState<Coach | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Coach | null>(null);
  const [accountTarget, setAccountTarget] = useState<Coach | null>(null);
  const [username, setUsername] = useState("");
  const [issuedLink, setIssuedLink] = useState<{ coach: Coach; link: PasswordLink } | null>(null);
  const format = useFormatter();

  const loadCoaches = useCallback(async () => {
    try {
      setLoading(true);
      setCoaches(await getCoaches());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadCoaches();
  }, [loadCoaches]);

  const filteredCoaches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return coaches;
    return coaches.filter((coach) => `${coach.last_name} ${coach.first_name}`.toLocaleLowerCase().includes(query));
  }, [coaches, search]);

  const openCreate = () => {
    setEditingCoach(null);
    setFirstName("");
    setLastName("");
    setEditorOpen(true);
  };

  const openEdit = (coach: Coach) => {
    setEditingCoach(coach);
    setFirstName(coach.first_name);
    setLastName(coach.last_name);
    setEditorOpen(true);
  };

  const saveCoach = async () => {
    const payload = { first_name: firstName.trim(), last_name: lastName.trim() };
    if (!payload.last_name) {
      toast.error(t("nameRequired"));
      return;
    }

    try {
      setSaving(true);
      if (editingCoach) {
        await updateCoach(editingCoach.id, payload);
        toast.success(t("updated"));
      } else {
        await createCoach(payload);
        toast.success(t("created"));
      }
      setEditorOpen(false);
      await loadCoaches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      await deleteCoach(deleteTarget.id);
      toast.success(t("deleted"));
      setDeleteTarget(null);
      await loadCoaches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("deleteError"));
    } finally {
      setSaving(false);
    }
  };

  const formatExpiry = (value: string) => format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "short" });

  const openCreateAccount = (coach: Coach) => {
    setAccountTarget(coach);
    setUsername("");
  };

  const createAccount = async () => {
    if (!accountTarget) return;
    try {
      setSaving(true);
      const link = await createCoachAccount(accountTarget.id, username);
      setIssuedLink({ coach: accountTarget, link });
      setAccountTarget(null);
      await loadCoaches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("account.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const issueLink = async (coach: Coach) => {
    try {
      setSaving(true);
      const link = await createCoachAccountLink(coach.id);
      setIssuedLink({ coach, link });
      await loadCoaches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("account.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const toggleAccount = async (coach: Coach) => {
    if (!coach.account) return;
    try {
      setSaving(true);
      await setCoachAccountActive(coach.id, !coach.account.is_active);
      toast.success(coach.account.is_active ? t("account.disabled") : t("account.enabled"));
      await loadCoaches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("account.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    if (!issuedLink) return;
    try {
      await navigator.clipboard.writeText(passwordLinkUrl(issuedLink.link.token));
      toast.success(t("account.copied"));
    } catch {
      toast.error(t("account.copyError"));
    }
  };

  const renderAccountStatus = (coach: Coach) => {
    const account = coach.account;
    if (!account) return <span className="text-sm text-muted-foreground">{t("account.none")}</span>;
    let status: ReactNode;
    if (!account.is_active) {
      status = <Badge variant="destructive">{t("account.statusDisabled")}</Badge>;
    } else if (account.password_set) {
      status = <Badge>{t("account.statusActive")}</Badge>;
    } else if (account.link_expires_at) {
      status = (
        <Badge variant="secondary">{t("account.statusInvited", { date: formatExpiry(account.link_expires_at) })}</Badge>
      );
    } else {
      status = <Badge variant="outline">{t("account.statusInviteExpired")}</Badge>;
    }
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="font-mono text-xs">{account.username}</span>
        {status}
      </div>
    );
  };

  const renderAccountActions = (coach: Coach) => {
    const account = coach.account;
    if (!account) {
      return (
        <Button
          variant="ghost"
          size="icon"
          disabled={saving}
          onClick={() => openCreateAccount(coach)}
          aria-label={t("account.create")}
          title={t("account.create")}
        >
          <KeyRound className="h-4 w-4" />
        </Button>
      );
    }
    const linkLabel = account.password_set ? t("account.resetLink") : t("account.inviteLink");
    return (
      <>
        {account.is_active && (
          <Button
            variant="ghost"
            size="icon"
            disabled={saving}
            onClick={() => issueLink(coach)}
            aria-label={linkLabel}
            title={linkLabel}
          >
            <Link2 className="h-4 w-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          disabled={saving}
          onClick={() => toggleAccount(coach)}
          aria-label={account.is_active ? t("account.disable") : t("account.enable")}
          title={account.is_active ? t("account.disable") : t("account.enable")}
        >
          <Power className={account.is_active ? "h-4 w-4 text-destructive" : "h-4 w-4"} />
        </Button>
      </>
    );
  };

  return (
    <div className="container mx-auto max-w-5xl p-6 md:p-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/admin" className="mb-2 inline-block text-sm text-muted-foreground hover:underline">
            {t("back")}
          </Link>
          <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          {t("create")}
        </Button>
      </div>

      <div className="mb-4">
        <Input
          className="max-w-sm"
          placeholder={t("search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("lastName")}</TableHead>
              <TableHead>{t("firstName")}</TableHead>
              <TableHead className="w-28">{t("athletes")}</TableHead>
              <TableHead className="w-48">{t("account.column")}</TableHead>
              <TableHead className="w-44 text-right">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="h-28 text-center text-muted-foreground">
                  {t("loading")}
                </TableCell>
              </TableRow>
            ) : filteredCoaches.length ? (
              filteredCoaches.map((coach) => (
                <TableRow key={coach.id}>
                  <TableCell className="font-medium">{coach.last_name}</TableCell>
                  <TableCell>{coach.first_name}</TableCell>
                  <TableCell>{coach.athlete_count}</TableCell>
                  <TableCell>{renderAccountStatus(coach)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {renderAccountActions(coach)}
                      <Button variant="ghost" size="icon" onClick={() => openEdit(coach)} aria-label={t("edit")}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={coach.athlete_count > 0 || !!coach.account}
                        onClick={() => setDeleteTarget(coach)}
                        aria-label={
                          coach.athlete_count > 0
                            ? t("deleteBlocked")
                            : coach.account
                              ? t("account.deleteBlocked")
                              : t("delete")
                        }
                        title={
                          coach.athlete_count > 0
                            ? t("deleteBlocked")
                            : coach.account
                              ? t("account.deleteBlocked")
                              : t("delete")
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="h-28 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={editorOpen} onOpenChange={(open) => !saving && setEditorOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingCoach ? t("editTitle") : t("createTitle")}</DialogTitle>
            <DialogDescription>{t("formDescription")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="coach-last-name">{t("lastName")}</Label>
              <Input
                id="coach-last-name"
                autoFocus
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                maxLength={100}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="coach-first-name">{t("firstNameOptional")}</Label>
              <Input
                id="coach-first-name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                maxLength={100}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button onClick={saveCoach} disabled={saving}>
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !saving && !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("deleteDescription", {
                name: deleteTarget ? `${deleteTarget.last_name} ${deleteTarget.first_name}` : "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={saving}>
              {saving ? t("deleting") : t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={accountTarget !== null} onOpenChange={(open) => !saving && !open && setAccountTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("account.createTitle")}</DialogTitle>
            <DialogDescription>
              {t("account.createDescription", { name: accountTarget ? coachName(accountTarget) : "" })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-2">
            <Label htmlFor="coach-username">{t("account.username")}</Label>
            <Input
              id="coach-username"
              autoFocus
              autoComplete="off"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              maxLength={50}
            />
            <p className="text-xs text-muted-foreground">{t("account.usernameHint")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccountTarget(null)} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button onClick={createAccount} disabled={saving || !username.trim()}>
              {saving ? t("saving") : t("account.createSubmit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={issuedLink !== null} onOpenChange={(open) => !open && setIssuedLink(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("account.linkTitle")}</DialogTitle>
            <DialogDescription>
              {issuedLink &&
                t("account.linkDescription", {
                  name: coachName(issuedLink.coach),
                  username: issuedLink.link.account.username,
                  date: formatExpiry(issuedLink.link.expires_at),
                })}
            </DialogDescription>
          </DialogHeader>
          {issuedLink && (
            <div className="grid gap-2 py-2">
              <Input
                readOnly
                value={passwordLinkUrl(issuedLink.link.token)}
                onFocus={(event) => event.target.select()}
              />
              <p className="text-xs text-muted-foreground">{t("account.linkOnce")}</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIssuedLink(null)}>
              {t("account.close")}
            </Button>
            <Button onClick={copyLink}>
              <Copy className="mr-2 h-4 w-4" />
              {t("account.copy")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
