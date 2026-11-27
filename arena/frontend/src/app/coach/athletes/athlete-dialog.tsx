"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { toast } from "sonner";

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { SimilarAthletesError, coachApi } from "@/lib/api/coach";
import { ClubAthlete, CoachAthlete, CoachAthleteInput } from "@/lib/interfaces";

interface AthleteDialogProps {
  open: boolean;
  athlete: CoachAthlete | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

const EMPTY: CoachAthleteInput = { last_name: "", first_name: "", gender: "male", birth_date: "" };

export function CoachAthleteDialog({ open, athlete, onOpenChange, onSaved }: AthleteDialogProps) {
  const t = useTranslations("Coach");
  const [form, setForm] = useState<CoachAthleteInput>(EMPTY);
  const [candidates, setCandidates] = useState<ClubAthlete[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCandidates(null);
    setForm(
      athlete
        ? {
            last_name: athlete.last_name,
            first_name: athlete.first_name,
            gender: athlete.gender === "female" ? "female" : "male",
            birth_date: athlete.birth_date ?? "",
          }
        : EMPTY,
    );
  }, [open, athlete]);

  const valid = form.last_name.trim() && form.first_name.trim() && form.birth_date;

  const save = async (force = false) => {
    try {
      setSaving(true);
      if (athlete) await coachApi.updateAthlete(athlete.id, form);
      else await coachApi.createAthlete(form, force);
      toast.success(t("athletes.saved"));
      onOpenChange(false);
      onSaved();
    } catch (error) {
      if (error instanceof SimilarAthletesError) setCandidates(error.candidates);
      else toast.error(error instanceof Error ? error.message : t("athletes.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const claim = async (candidate: ClubAthlete) => {
    try {
      setSaving(true);
      await coachApi.claimAthlete(candidate.id);
      toast.success(t("athletes.claimed"));
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("athletes.saveError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !saving && onOpenChange(value)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{athlete ? t("athletes.editTitle") : t("athletes.createTitle")}</DialogTitle>
          <DialogDescription>
            {candidates ? t("athletes.similarDescription") : t("athletes.formHint")}
          </DialogDescription>
        </DialogHeader>

        {candidates ? (
          <div className="grid gap-2 py-2">
            {candidates.map((candidate) => (
              <div key={candidate.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                <div className="text-sm">
                  <div className="font-medium">
                    {candidate.last_name} {candidate.first_name}
                    {candidate.birth_year ? `, ${candidate.birth_year}` : ""}
                  </div>
                  <div className="text-muted-foreground">{candidate.coaches_last_name.join(", ") || "—"}</div>
                </div>
                {candidate.is_mine ? (
                  <span className="text-xs text-muted-foreground">{t("athletes.alreadyMine")}</span>
                ) : (
                  <Button size="sm" variant="outline" disabled={saving} onClick={() => claim(candidate)}>
                    {t("athletes.thisIsThem")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="athlete-last-name">{t("athletes.lastName")}</Label>
              <Input
                id="athlete-last-name"
                value={form.last_name}
                maxLength={100}
                onChange={(event) => setForm({ ...form, last_name: event.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="athlete-first-name">{t("athletes.firstName")}</Label>
              <Input
                id="athlete-first-name"
                value={form.first_name}
                maxLength={100}
                onChange={(event) => setForm({ ...form, first_name: event.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="athlete-birth-date">{t("athletes.birthDate")}</Label>
                <Input
                  id="athlete-birth-date"
                  type="date"
                  value={form.birth_date}
                  onChange={(event) => setForm({ ...form, birth_date: event.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t("athletes.gender")}</Label>
                <Select
                  value={form.gender}
                  onValueChange={(value) => setForm({ ...form, gender: value as CoachAthleteInput["gender"] })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">{t("athletes.male")}</SelectItem>
                    <SelectItem value="female">{t("athletes.female")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          {candidates ? (
            <Button variant="secondary" disabled={saving} onClick={() => save(true)}>
              {t("athletes.createAnyway")}
            </Button>
          ) : (
            <Button disabled={saving || !valid} onClick={() => save(false)}>
              {t("save")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
