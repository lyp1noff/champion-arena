"use client";

import { useEffect, useMemo, useState } from "react";

import { useTranslations } from "next-intl";

import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { getCoaches } from "@/lib/api/api";
import { createAthlete, getAthleteById, updateAthlete } from "@/lib/api/athletes";
import { Athlete, Coach } from "@/lib/interfaces";

function makeSchema(t: (key: string) => string) {
  return z.object({
    last_name: z
      .string()
      .trim()
      .min(2, { message: t("errors.lastName") }),
    first_name: z
      .string()
      .trim()
      .min(2, { message: t("errors.firstName") }),
    gender: z.string().nonempty({ message: t("errors.gender") }),
    birth_date: z.string().nonempty({ message: t("errors.birthDate") }),
    coaches_id: z.array(z.number()).default([]),
  });
}

type FormValues = z.infer<ReturnType<typeof makeSchema>>;

interface AthleteFormProps {
  athleteId?: number;
  onSuccess?: (athlete: Athlete) => void;
  onCancel?: () => void;
}

export default function AthleteForm({ athleteId, onSuccess, onCancel }: AthleteFormProps) {
  const t = useTranslations("AthleteForm");
  const formSchema = useMemo(() => makeSchema(t), [t]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [isLoadingCoaches, setIsLoadingCoaches] = useState(true);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      last_name: "",
      first_name: "",
      gender: "",
      birth_date: "",
      coaches_id: [],
    },
  });

  // загрузка коучей
  useEffect(() => {
    const fetchCoaches = async () => {
      setIsLoadingCoaches(true);
      try {
        const data = await getCoaches();
        setCoaches(data);
      } catch (error) {
        console.error("Error fetching coaches:", error);
        toast.error(t("loadCoachesError"));
      } finally {
        setIsLoadingCoaches(false);
      }
    };

    fetchCoaches();
  }, [t]);

  useEffect(() => {
    if (athleteId) {
      (async () => {
        try {
          const athlete = await getAthleteById(athleteId);
          form.reset({
            first_name: athlete.first_name,
            last_name: athlete.last_name,
            gender: athlete.gender,
            birth_date: athlete.birth_date,
            coaches_id: athlete.coaches_id,
          });
        } catch (err) {
          console.error(err);
          toast.error(t("loadError"));
        }
      })();
    }
  }, [athleteId, form, t]);

  const handleSubmitInternal = async (values: FormValues) => {
    setSubmitting(true);
    try {
      const payload = {
        ...values,
        birth_date: format(values.birth_date, "yyyy-MM-dd"),
      };

      let athlete: Athlete;
      if (!athleteId) {
        athlete = await createAthlete(payload);
        toast.success(t("created"));
      } else {
        athlete = await updateAthlete(athleteId, payload);
        toast.success(t("updated"));
      }

      onSuccess?.(athlete);
    } catch (err) {
      console.error(err);
      toast.error(t("saveError"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmitInternal)} className="space-y-6">
        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="last_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("lastName")}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="first_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("firstName")}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="gender"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("gender")}</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder={t("selectGender")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="male">{t("male")}</SelectItem>
                    <SelectItem value="female">{t("female")}</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="birth_date"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("birthDate")}</FormLabel>
                <FormControl>
                  <Input
                    type="date"
                    className="block w-full"
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    max={format(new Date(), "yyyy-MM-dd")}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="coaches_id"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("coaches")}</FormLabel>
              <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
                <PopoverTrigger asChild>
                  <FormControl>
                    <Button variant="outline" role="combobox" className="w-full justify-between">
                      <span className="truncate">
                        {field.value.length > 0
                          ? coaches
                              .filter((coach) => field.value.includes(coach.id))
                              .map((coach) => coach.last_name)
                              .join(", ") || t("coachesSelected", { count: field.value.length })
                          : t("selectCoaches")}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
                    </Button>
                  </FormControl>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                  <Command>
                    <CommandInput placeholder={t("searchCoaches")} />
                    <CommandList>
                      <CommandEmpty>{t("noCoaches")}</CommandEmpty>
                      <CommandGroup>
                        {coaches.map((coach) => (
                          <CommandItem
                            key={coach.id}
                            value={coach.last_name}
                            onSelect={() => {
                              const currentCoaches = field.value || [];
                              const coachIndex = currentCoaches.indexOf(coach.id);

                              if (coachIndex > -1) {
                                // remove
                                const newCoaches = currentCoaches.filter((id) => id !== coach.id);
                                form.setValue("coaches_id", newCoaches);
                              } else {
                                // add
                                form.setValue("coaches_id", [...currentCoaches, coach.id]);
                              }
                            }}
                          >
                            <div className="flex items-center gap-2">
                              <div
                                className={`w-4 h-4 border rounded flex items-center justify-center ${
                                  field.value?.includes(coach.id) ? "bg-primary border-primary" : "border-gray-300"
                                }`}
                              >
                                {field.value?.includes(coach.id) && (
                                  <span className="w-3 h-3 text-white flex items-center justify-center">
                                    <Check size={12} />
                                  </span>
                                )}
                              </div>
                              {coach.last_name}
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel ?? (() => history.back())}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={submitting || isLoadingCoaches}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {!athleteId ? t("create") : t("save")}
          </Button>
        </div>
      </form>
    </Form>
  );
}
