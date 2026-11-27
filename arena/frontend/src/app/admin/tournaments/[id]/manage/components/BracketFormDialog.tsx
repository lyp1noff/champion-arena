import { useEffect, useMemo, useState } from "react";

import { useTranslations } from "next-intl";

import {
  CreateBracketSchema,
  defaultBracketValues,
  makeBracketSchema,
} from "@/app/admin/tournaments/[id]/manage/components/bracketSchema";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronsUpDown, Plus } from "lucide-react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { createCategory } from "@/lib/api/brackets";
import { Category } from "@/lib/interfaces";

import CreateCategoryDialog from "./CreateCategoryDialog";

interface BracketFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: CreateBracketSchema) => Promise<void>;
  initialValues?: Partial<CreateBracketSchema>;
  categories: Category[];
  mode?: "create" | "edit";
  loadCategories: () => void;
}

export default function BracketFormDialog({
  open,
  onClose,
  onSubmit,
  initialValues = {},
  categories,
  mode = "create",
  loadCategories,
}: BracketFormDialogProps) {
  const t = useTranslations("Manage.bracketForm");
  const tm = useTranslations("Manage");
  const schema = useMemo(() => makeBracketSchema(t), [t]);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [openCategoryPopover, setOpenCategoryPopover] = useState(false);

  const form = useForm<CreateBracketSchema>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...defaultBracketValues,
      ...initialValues,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        ...defaultBracketValues,
        ...initialValues,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, open]);

  const handleSubmit = async (data: CreateBracketSchema) => {
    await onSubmit(data);
    onClose();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{mode === "edit" ? t("editTitle") : t("createTitle")}</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="category_id"
                render={({ field }) => {
                  const selectedCategory = categories.find((c) => c.id.toString() === field.value);

                  return (
                    <FormItem>
                      <FormLabel>{t("category")}</FormLabel>
                      <Popover open={openCategoryPopover} onOpenChange={setOpenCategoryPopover}>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button variant="outline" role="combobox" className="w-full justify-between">
                              <span className="truncate">
                                {selectedCategory ? selectedCategory.name : t("selectCategory")}
                              </span>
                              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                          <Command>
                            <CommandInput placeholder={t("searchCategories")} />
                            <CommandList>
                              <CommandEmpty>{t("noCategories")}</CommandEmpty>
                              <CommandGroup>
                                {categories.map((category) => (
                                  <CommandItem
                                    key={category.id}
                                    value={category.name + category.id}
                                    onSelect={() => {
                                      field.onChange(category.id.toString());
                                      setOpenCategoryPopover(false);
                                    }}
                                  >
                                    {category.name}
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </CommandList>
                            <div className="border-t p-2">
                              <Button
                                type="button"
                                variant="secondary"
                                className="w-full"
                                onClick={() => {
                                  setOpenCategoryPopover(false);
                                  setShowCreateCategory(true);
                                }}
                              >
                                <Plus className="h-4 w-4" />
                                {t("createCategory")}
                              </Button>
                            </div>
                          </Command>
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  );
                }}
              />

              <FormField
                control={form.control}
                name="group_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("group")}</FormLabel>
                    <FormControl>
                      <Input type="number" min={1} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("type")}</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t("selectType")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="single_elimination">{tm("bracketType.single_elimination")}</SelectItem>
                        <SelectItem value="round_robin">{tm("bracketType.round_robin")}</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                  {tm("cancel")}
                </Button>
                <Button type="submit">{mode === "edit" ? tm("save") : t("create")}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
      <CreateCategoryDialog
        open={showCreateCategory}
        onClose={() => setShowCreateCategory(false)}
        onCreate={async (data) => {
          const created = await createCategory(data);
          loadCategories();
          form.setValue("category_id", created.id.toString());
        }}
      />
    </>
  );
}
