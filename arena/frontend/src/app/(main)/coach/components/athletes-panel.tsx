"use client";

import { useCallback, useEffect, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";

import { Pencil, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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

  const formatDate = (value: string | null) => (value ? format.dateTime(new Date(value), { dateStyle: "short" }) : "—");

  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-4">
        <h2 className="mb-1 font-semibold">{t("athletes.searchTitle")}</h2>
        <p className="mb-3 text-sm text-muted-foreground">{t("athletes.searchHint")}</p>
        <Input
          className="max-w-sm"
          placeholder={t("athletes.searchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {results && (
          <div className="mt-3 space-y-2">
            {results.length === 0 && <p className="text-sm text-muted-foreground">{t("athletes.searchEmpty")}</p>}
            {results.map((athlete) => (
              <div key={athlete.id} className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
                <div>
                  <span className="font-medium">
                    {athlete.last_name} {athlete.first_name}
                  </span>
                  {athlete.birth_year ? `, ${athlete.birth_year}` : ""}
                  <span className="ml-2 text-muted-foreground">{athlete.coaches_last_name.join(", ")}</span>
                </div>
                {athlete.is_mine ? (
                  <span className="text-xs text-muted-foreground">{t("athletes.alreadyMine")}</span>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => claim(athlete)}>
                    <UserPlus className="mr-1 h-4 w-4" />
                    {t("athletes.claim")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">{t("athletes.title")}</h2>
        <Button
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          {t("athletes.create")}
        </Button>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("athletes.name")}</TableHead>
              <TableHead>{t("athletes.birthDate")}</TableHead>
              <TableHead>{t("athletes.gender")}</TableHead>
              <TableHead>{t("athletes.coaches")}</TableHead>
              <TableHead className="w-16" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="h-20 text-center text-muted-foreground">
                  {t("loading")}
                </TableCell>
              </TableRow>
            ) : athletes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-20 text-center text-muted-foreground">
                  {t("athletes.empty")}
                </TableCell>
              </TableRow>
            ) : (
              athletes.map((athlete) => (
                <TableRow key={athlete.id}>
                  <TableCell className="font-medium">
                    {athlete.last_name} {athlete.first_name}
                  </TableCell>
                  <TableCell>
                    {athlete.birth_date ? (
                      formatDate(athlete.birth_date)
                    ) : (
                      <span className="text-destructive">{t("athletes.birthDateMissing")}</span>
                    )}
                  </TableCell>
                  <TableCell>{athlete.gender === "female" ? t("athletes.female") : t("athletes.male")}</TableCell>
                  <TableCell className="text-muted-foreground">{athlete.coaches_last_name.join(", ")}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("athletes.editTitle")}
                      onClick={() => {
                        setEditing(athlete);
                        setDialogOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <CoachAthleteDialog open={dialogOpen} athlete={editing} onOpenChange={setDialogOpen} onSaved={load} />
    </div>
  );
}
