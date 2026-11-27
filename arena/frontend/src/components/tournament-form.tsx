"use client";

import { useEffect, useMemo, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { useMediaQuery } from "@/hooks/use-media-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { parseISO } from "date-fns";
import { enGB, ru, uk } from "date-fns/locale";
import { CalendarIcon, Loader2 } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { uploadImage } from "@/lib/api/api";
import { createTournament, getTournamentById, importCbrFile, updateTournament } from "@/lib/api/tournaments";
import { formatDateToISO } from "@/lib/utils";

import { DateRange as DateRangeComponent } from "./date-range";

function makeSchema(t: (key: string) => string) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(3, { message: t("errors.name") }),
      location: z
        .string()
        .trim()
        .min(3, { message: t("errors.location") }),
      tournament_range: z.object({
        from: z.date({ required_error: t("errors.dates") }),
        to: z.date({ required_error: t("errors.dates") }),
      }),
      registration_range: z.object({
        from: z.date({ required_error: t("errors.registrationDates") }),
        to: z.date({ required_error: t("errors.registrationDates") }),
      }),
    })
    .refine((data) => data.tournament_range.to >= data.tournament_range.from, {
      message: t("errors.endBeforeStart"),
      path: ["tournament_range.to"],
    })
    .refine((data) => data.registration_range.to >= data.registration_range.from, {
      message: t("errors.registrationEndBeforeStart"),
      path: ["registration_range.to"],
    })
    .refine((data) => data.tournament_range.from >= data.registration_range.to, {
      message: t("errors.startBeforeRegistrationEnd"),
      path: ["tournament_range.from"],
    });
}

type FormValues = z.infer<ReturnType<typeof makeSchema>>;

const CALENDAR_LOCALES: Record<string, typeof uk> = { "uk-UA": uk, "ru-RU": ru, "en-GB": enGB };

interface TournamentFormProps {
  tournamentId?: number;
  onSuccess?: () => void;
}

export function TournamentForm({ tournamentId, onSuccess }: TournamentFormProps) {
  const locale = useLocale();
  const t = useTranslations("TournamentForm");
  const formSchema = useMemo(() => makeSchema(t), [t]);
  const wide = useMediaQuery("(min-width: 640px)");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [structureFile, setStructureFile] = useState<File | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      location: "",
      tournament_range: { from: new Date(), to: new Date() },
      registration_range: { from: new Date(), to: new Date() },
    },
  });

  useEffect(() => {
    if (tournamentId) {
      (async () => {
        try {
          const tournament = await getTournamentById(tournamentId);
          form.reset({
            name: tournament.name,
            location: tournament.location,
            tournament_range: {
              from: parseISO(tournament.start_date),
              to: parseISO(tournament.end_date),
            },
            registration_range: {
              from: parseISO(tournament.registration_start_date),
              to: parseISO(tournament.registration_end_date),
            },
          });
        } catch (err) {
          console.error(err);
          toast.error(t("loadError"));
        }
      })();
    }
  }, [tournamentId, form, t]);

  const onSubmit = async (values: FormValues) => {
    setIsSubmitting(true);
    try {
      let uploadedImageUrl = "";
      if (selectedImage) uploadedImageUrl = (await uploadImage(selectedImage, "champion/tournaments")) || "";

      const payload = {
        name: values.name,
        location: values.location,
        start_date: formatDateToISO(values.tournament_range.from),
        end_date: formatDateToISO(values.tournament_range.to),
        registration_start_date: formatDateToISO(values.registration_range.from),
        registration_end_date: formatDateToISO(values.registration_range.to),
        ...(uploadedImageUrl && { image_url: uploadedImageUrl }),
      };

      const result = tournamentId ? await updateTournament(tournamentId, payload) : await createTournament(payload);

      toast.success(tournamentId ? t("updated") : t("created"));

      const finalId = tournamentId || result?.id;
      if (structureFile && finalId) {
        await importCbrFile(finalId, structureFile);
        toast.success(t("structureImported"));
      }

      onSuccess?.();
    } catch (err) {
      console.error(err);
      toast.error(t("saveError"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {/* Name & Location */}
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("name")}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="location"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("location")}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Date Ranges */}
        <div className="grid gap-6 sm:grid-cols-2">
          {(["registration_range", "tournament_range"] as const).map((name) => (
            <FormField
              key={name}
              control={form.control}
              name={name}
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>{name === "registration_range" ? t("registrationDates") : t("dates")}</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={`w-full pl-3 text-left font-normal ${
                            !field.value?.from && "text-muted-foreground"
                          }`}
                        >
                          {field.value?.from ? (
                            field.value.to ? (
                              <>
                                <DateRangeComponent start={field.value.from} end={field.value.to} locale={locale} />
                              </>
                            ) : (
                              <DateRangeComponent start={field.value.from} end={field.value.from} locale={locale} />
                            )
                          ) : (
                            <span>{t("selectDates")}</span>
                          )}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="range"
                        selected={field.value as DateRange | undefined}
                        onSelect={field.onChange}
                        numberOfMonths={wide ? 2 : 1}
                        weekStartsOn={1}
                        locale={CALENDAR_LOCALES[locale] ?? uk}
                        className="rounded-lg border shadow-sm"
                      />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
        </div>

        {/* Image & File Uploads */}
        <div>
          <label className="text-sm font-medium">{t("image")}</label>
          <Input
            type="file"
            accept="image/*"
            className={"mt-2"}
            onChange={(e) => e.target.files?.[0] && setSelectedImage(e.target.files[0])}
          />
          <p className="mt-2 text-xs text-muted-foreground">{t("imageHint")}</p>
        </div>

        <div>
          <label className="text-sm font-medium">{t("structureFile")}</label>
          <Input
            type="file"
            accept=".json,.cbr"
            className={"mt-2"}
            onChange={(e) => e.target.files?.[0] && setStructureFile(e.target.files[0])}
          />
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onSuccess?.()}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {!tournamentId ? t("create") : t("save")}
          </Button>
        </div>
      </form>
    </Form>
  );
}
