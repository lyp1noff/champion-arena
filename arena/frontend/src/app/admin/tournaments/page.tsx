"use client";

import { Suspense } from "react";

import { useTranslations } from "next-intl";
import Link from "next/link";

import { Plus } from "lucide-react";

import ScreenLoader from "@/components/loader";
import { Page, PageHeader } from "@/components/shell/page";
import DataTable from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import useDataTable from "./hooks/use-data-table";

function TournamentTableWrapper() {
  const t = useTranslations("AdminTournaments");

  const {
    data,
    totalPages,
    totalRecords,
    pagination,
    onPaginationChange,
    sorting,
    onSortingChange,
    search,
    setSearch,
    columns,
  } = useDataTable();

  return (
    <Page>
      <PageHeader
        title={t("title")}
        actions={
          <Button asChild>
            <Link href="/admin/tournaments/create">
              <Plus className="h-4 w-4" />
              {t("create")}
            </Link>
          </Button>
        }
      />
      <div className="mb-4 sm:max-w-sm">
        <Input
          placeholder={t("search")}
          value={search}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value.trim())}
        />
      </div>
      <DataTable
        columns={columns}
        data={data}
        totalPages={totalPages}
        totalRecords={totalRecords}
        pagination={pagination}
        setPagination={onPaginationChange}
        sorting={sorting}
        setSorting={onSortingChange}
      />
    </Page>
  );
}

export default function TournamentsPage() {
  return (
    <Suspense fallback={<ScreenLoader />}>
      <TournamentTableWrapper />
    </Suspense>
  );
}
