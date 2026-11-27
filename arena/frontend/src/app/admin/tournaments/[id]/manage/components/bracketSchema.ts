import { z } from "zod";

export function makeBracketSchema(t: (key: string) => string) {
  return z.object({
    category_id: z.string().min(1, t("errors.category")),
    group_id: z.coerce.number().min(1, t("errors.group")),
    type: z.enum(["single_elimination", "round_robin"]),
  });
}

export type CreateBracketSchema = z.infer<ReturnType<typeof makeBracketSchema>>;

export const defaultBracketValues: CreateBracketSchema = {
  category_id: "",
  group_id: 1,
  type: "single_elimination",
};
