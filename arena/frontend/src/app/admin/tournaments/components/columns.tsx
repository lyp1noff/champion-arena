import Link from "next/link";

import { ColumnDef } from "@tanstack/react-table";

import { DateRange } from "@/components/date-range";
import DataTableColumnHeader from "@/components/table/data-table-column-header";
import { Badge } from "@/components/ui/badge";

import { TOURNAMENT_STATUS, Tournament } from "@/lib/interfaces";

import { DataTableRowActions } from "./row-actions";

type Translate = (key: string) => string;

const STATUS_VARIANT: Record<Tournament["status"], "default" | "secondary" | "destructive" | "outline"> = {
  [TOURNAMENT_STATUS.DRAFT]: "secondary",
  [TOURNAMENT_STATUS.UPCOMING]: "default",
  [TOURNAMENT_STATUS.STARTED]: "destructive",
  [TOURNAMENT_STATUS.FINISHED]: "outline",
};

export function columns(onDataChanged: () => void, locale: string, t: Translate): ColumnDef<Tournament>[] {
  return [
    {
      accessorKey: "name",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.name")} />,
      cell: ({ row }) => (
        <div>
          <Link href={`/admin/tournaments/${row.original.id}`} className="font-medium hover:underline">
            {row.original.name}
          </Link>
          <div className="text-xs text-muted-foreground sm:hidden">
            <DateRange start={row.original.start_date} end={row.original.end_date} locale={locale} />
          </div>
        </div>
      ),
      size: 320,
    },
    {
      id: "start_date",
      accessorKey: "start_date",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.date")} />,
      cell: ({ row }) => <DateRange start={row.original.start_date} end={row.original.end_date} locale={locale} />,
      size: 200,
      meta: { className: "hidden sm:table-cell" },
    },
    {
      id: "status",
      accessorKey: "status",
      header: ({ column }) => <DataTableColumnHeader column={column} title={t("columns.status")} />,
      cell: ({ row }) => (
        <Badge variant={STATUS_VARIANT[row.original.status] ?? "secondary"}>{t(`status.${row.original.status}`)}</Badge>
      ),
      size: 120,
    },
    {
      id: "actions",
      cell: ({ row }) => <DataTableRowActions row={row} onDataChanged={onDataChanged} />,
      size: 40,
      meta: { className: "text-right" },
    },
  ];
}
