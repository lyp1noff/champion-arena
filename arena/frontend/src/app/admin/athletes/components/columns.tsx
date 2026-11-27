import { ColumnDef } from "@tanstack/react-table";

import DataTableColumnHeader from "@/components/table/data-table-column-header";

import { Athlete } from "@/lib/interfaces";

import { DataTableRowActions } from "./row-actions";

type Translate = (key: string) => string;

/** Placeholder birth dates (1111-11-11 and similar) produce absurd ages; show them as unknown. */
function displayAge(age: string | number | null | undefined): string {
  const value = Number(age);
  return Number.isFinite(value) && value > 0 && value < 100 ? String(value) : "—";
}

function displayGender(gender: string | null | undefined, t: Translate): string {
  return gender === "male" || gender === "female" ? t(`gender.${gender}`) : "—";
}

export function columns(onDataChanged: () => void, t: Translate): ColumnDef<Athlete>[] {
  return [
    {
      accessorKey: "last_name",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.name")} />,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">
            {row.original.last_name} {row.original.first_name}
          </div>
          <div className="text-xs text-muted-foreground sm:hidden">
            {[displayAge(row.original.age), row.original.coaches_last_name?.join(", ")]
              .filter((part) => part && part !== "—")
              .join(" · ")}
          </div>
        </div>
      ),
      size: 260,
    },
    {
      accessorKey: "gender",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.gender")} />,
      cell: ({ row }) => displayGender(row.original.gender, t),
      size: 110,
      meta: { className: "hidden md:table-cell" },
    },
    {
      accessorKey: "age",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.age")} />,
      cell: ({ row }) => displayAge(row.original.age),
      size: 80,
      meta: { className: "hidden sm:table-cell" },
    },
    {
      accessorKey: "coaches_last_name",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.coaches")} />,
      cell: ({ row }) => row.original.coaches_last_name?.join(", ") || "—",
      size: 200,
      meta: { className: "hidden sm:table-cell" },
    },
    {
      id: "actions",
      cell: ({ row }) => <DataTableRowActions row={row} onDataChanged={onDataChanged} />,
      size: 40,
      meta: { className: "text-right" },
    },
  ];
}
