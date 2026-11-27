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

function AthletesTableWrapper() {
  const t = useTranslations("AdminAthletes");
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
    coachSearch,
    setCoachSearch,
    columns,
  } = useDataTable();

  return (
    <Page>
      <PageHeader
        title={t("title")}
        actions={
          <Button asChild>
            <Link href="/admin/athletes/create">
              <Plus className="h-4 w-4" />
              {t("create")}
            </Link>
          </Button>
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:max-w-2xl">
        <Input placeholder={t("searchAthlete")} value={search} onChange={(e) => setSearch(e.target.value.trim())} />
        <Input
          placeholder={t("searchCoach")}
          value={coachSearch}
          onChange={(e) => setCoachSearch(e.target.value.trim())}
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

export default function AthletesPage() {
  return (
    <Suspense fallback={<ScreenLoader />}>
      <AthletesTableWrapper />
    </Suspense>
  );
}
