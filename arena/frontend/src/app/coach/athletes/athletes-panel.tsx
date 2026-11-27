"use client";

import { useCallback, useEffect, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";

import { Pencil, Plus, Search, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, Page, PageHeader } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { coachApi } from "@/lib/api/coach";
import { ClubAthlete, CoachAthlete } from "@/lib/interfaces";

import { CoachAthleteDialog } from "./athlete-dialog";

export function AthletesPanel() {
  const t = useTranslations("Coach");
  const format = useFormatter();
  const [athletes, setAthletes] = useState<CoachAthlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CoachAthlete | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ClubAthlete[] | null>(null);

  const load = useCallback(async () => {
    try {
      setAthletes(await coachApi.myAthletes());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      coachApi
        .searchAthletes(trimmed)
        .then(setResults)
        .catch(() => setResults([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const claim = async (athlete: ClubAthlete) => {
    try {
      await coachApi.claimAthlete(athlete.id);
      toast.success(t("athletes.claimed"));
      setResults(
        (current) => current?.map((item) => (item.id === athlete.id ? { ...item, is_mine: true } : item)) ?? null,
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("athletes.saveError"));
    }
  };

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const formatDate = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });

  return (
    <Page className="max-w-4xl">
      <PageHeader
        title={t("athletes.title")}
        description={t("athletes.description")}
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {t("athletes.create")}
          </Button>
        }
      />

      <section className="mb-8 space-y-3 rounded-lg border bg-card p-4">
        <div>
          <h2 className="font-medium">{t("athletes.searchTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("athletes.searchHint")}</p>
        </div>
        <div className="relative sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t("athletes.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {results &&
          (results.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("athletes.searchEmpty")}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {results.map((athlete) => (
                <li key={athlete.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {athlete.last_name} {athlete.first_name}
                      {athlete.birth_year ? (
                        <span className="font-normal text-muted-foreground">, {athlete.birth_year}</span>
                      ) : null}
                    </div>
                    <div className="truncate text-muted-foreground">{athlete.coaches_last_name.join(", ") || "—"}</div>
                  </div>
                  {athlete.is_mine ? (
                    <span className="shrink-0 text-xs text-muted-foreground">{t("athletes.alreadyMine")}</span>
                  ) : (
                    <Button size="sm" variant="outline" className="shrink-0" onClick={() => claim(athlete)}>
                      <UserPlus className="h-4 w-4" />
                      {t("athletes.claim")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </section>

      <h2 className="mb-3 text-lg font-semibold">
        {t("athletes.listTitle")} {!loading && <span className="text-muted-foreground">({athletes.length})</span>}
      </h2>
      {loading ? (
        <EmptyState>{t("loading")}</EmptyState>
      ) : athletes.length === 0 ? (
        <EmptyState>{t("athletes.empty")}</EmptyState>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {athletes.map((athlete) => (
            <li key={athlete.id} className="flex items-center gap-3 p-3 sm:px-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {athlete.last_name} {athlete.first_name}
                </div>
                <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                  {athlete.birth_date ? (
                    <span>{formatDate(athlete.birth_date)}</span>
                  ) : (
                    <span className="text-destructive">{t("athletes.birthDateMissing")}</span>
                  )}
                  <span>{athlete.gender === "female" ? t("athletes.female") : t("athletes.male")}</span>
                  {athlete.coaches_last_name.length > 1 && <span>{athlete.coaches_last_name.join(", ")}</span>}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0"
                aria-label={t("athletes.editTitle")}
                title={t("athletes.editTitle")}
                onClick={() => {
                  setEditing(athlete);
                  setDialogOpen(true);
                }}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <CoachAthleteDialog open={dialogOpen} athlete={editing} onOpenChange={setDialogOpen} onSaved={load} />
    </Page>
  );
}
