import { z } from "zod";

export function makeCategorySchema(t: (key: string) => string) {
  return z
    .object({
      name: z.string().trim().min(1, t("errors.name")),
      min_age: z.coerce.number().int().min(1, t("errors.minAge")),
      max_age: z.coerce.number().int().min(1, t("errors.maxAge")),
      gender: z.enum(["male", "female"]),
    })
    .refine((data) => data.min_age <= data.max_age, {
      message: t("errors.ageRange"),
      path: ["max_age"],
    });
}

export type CreateCategorySchema = z.infer<ReturnType<typeof makeCategorySchema>>;
