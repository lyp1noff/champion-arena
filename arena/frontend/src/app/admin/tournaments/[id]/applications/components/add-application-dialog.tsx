"use client";

import { useMemo, useState } from "react";

import { useTranslations } from "next-intl";

import { UserPlus } from "lucide-react";
import { toast } from "sonner";

import AthleteForm from "@/components/athlete-form";
import { SearchSelect } from "@/components/search-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

import { createApplication } from "@/lib/api/applications";
import { Athlete, Category, Coach } from "@/lib/interfaces";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tournamentId: number;
  coaches: Coach[];
  athletes: Athlete[];
  categories: Category[];
  onAthleteCreated: (athlete: Athlete) => void;
  onSubmitted: () => Promise<void> | void;
}

export function AddApplicationDialog({
  open,
  onOpenChange,
  tournamentId,
  coaches,
  athletes,
  categories,
  onAthleteCreated,
  onSubmitted,
}: Props) {
  const t = useTranslations("AdminApplications");
  const [coachId, setCoachId] = useState<number | null>(null);
  const [athleteId, setAthleteId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [creatingAthlete, setCreatingAthlete] = useState(false);
  const [busy, setBusy] = useState(false);

  const coachOptions = useMemo(
    () =>
      coaches.map((coach) => ({
        value: coach.id,
        label: [coach.last_name, coach.first_name].filter(Boolean).join(" "),
      })),
    [coaches],
  );
  const athleteOptions = useMemo(
    () =>
      athletes
        .filter((athlete) => coachId !== null && athlete.coaches_id?.includes(coachId))
        .map((athlete) => ({ value: athlete.id, label: `${athlete.last_name} ${athlete.first_name}` })),
    [athletes, coachId],
  );
  const categoryOptions = useMemo(() => categories.map((c) => ({ value: c.id, label: c.name })), [categories]);

  const submit = async () => {
    if (!athleteId || !categoryId) return;
    try {
      setBusy(true);
      await createApplication({ tournament_id: tournamentId, athlete_id: athleteId, category_id: categoryId });
      toast.success(t("add.done"));
      // Keep coach and athlete: the next application is usually another category of the same child.
      setCategoryId(null);
      await onSubmitted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open && !creatingAthlete} onOpenChange={(value) => !busy && onOpenChange(value)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("add.title")}</DialogTitle>
            <DialogDescription>{t("add.description")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>{t("coach")}</Label>
              <SearchSelect
                options={coachOptions}
                value={coachId}
                onChange={(value) => {
                  setCoachId(value);
                  setAthleteId(null);
                }}
                placeholder={t("add.selectCoach")}
                searchPlaceholder={t("add.search")}
                emptyText={t("add.noCoaches")}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>{t("athlete")}</Label>
              <SearchSelect
                options={athleteOptions}
                value={athleteId}
                onChange={setAthleteId}
                disabled={coachId === null}
                placeholder={coachId === null ? t("add.coachFirst") : t("add.selectAthlete")}
                searchPlaceholder={t("add.search")}
                emptyText={t("add.noAthletes")}
              />
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto justify-start px-0"
                onClick={() => setCreatingAthlete(true)}
              >
                <UserPlus className="h-4 w-4" />
                {t("add.createAthlete")}
              </Button>
            </div>
            <div className="grid gap-1.5">
              <Label>{t("category")}</Label>
              <SearchSelect
                options={categoryOptions}
                value={categoryId}
                onChange={setCategoryId}
                placeholder={t("add.selectCategory")}
                searchPlaceholder={t("add.search")}
                emptyText={t("add.noCategories")}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              {t("close")}
            </Button>
            <Button disabled={busy || !athleteId || !categoryId} onClick={submit}>
              {t("add.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={creatingAthlete} onOpenChange={setCreatingAthlete}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("add.createAthlete")}</DialogTitle>
            <DialogDescription className="sr-only">{t("add.createAthlete")}</DialogDescription>
          </DialogHeader>
          <AthleteForm
            onSuccess={(athlete: Athlete) => {
              onAthleteCreated(athlete);
              setCoachId(athlete.coaches_id?.[0] ?? coachId);
              setAthleteId(athlete.id);
              setCreatingAthlete(false);
              toast.success(t("add.athleteCreated"));
            }}
            onCancel={() => setCreatingAthlete(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
