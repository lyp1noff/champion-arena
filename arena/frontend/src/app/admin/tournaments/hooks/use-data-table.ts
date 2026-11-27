import { useCallback, useEffect, useState } from "react";

import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";

import { PaginationState, SortingState } from "@tanstack/react-table";

import { getTournaments } from "@/lib/api/tournaments";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { Tournament } from "@/lib/interfaces";

import { columns } from "../components/columns";

export default function useDataTable() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("AdminTournaments");

  const pageFromUrl = Number(searchParams.get("page")) || 1;
  const pageSizeFromUrl = Number(searchParams.get("size")) || 10;
  const sortFromUrl = searchParams.get("sort") || "start_date";
  const orderFromUrl = searchParams.get("order") === "asc" ? "asc" : "desc";
  const searchFromUrl = searchParams.get("search") || "";

  const [data, setData] = useState<Tournament[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRecords, setTotalRecords] = useState(0);

  const [search, setSearch] = useState(searchFromUrl);

  const debouncedSearch = useDebounce(search, 500);

  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: pageFromUrl - 1,
    pageSize: pageSizeFromUrl,
  });

  const [sorting, setSorting] = useState<SortingState>([{ id: sortFromUrl, desc: orderFromUrl === "desc" }]);

  const onPaginationChange: typeof setPagination = (updater) => {
    setPagination((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      return next.pageSize !== prev.pageSize ? { ...next, pageIndex: 0 } : next;
    });
  };

  const onSortingChange: typeof setSorting = (updater) => {
    setSorting((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setPagination((p) => ({ ...p, pageIndex: 0 }));
      return next;
    });
  };

  useEffect(() => {
    const params = new URLSearchParams();
    params.set("page", String(pagination.pageIndex + 1));
    params.set("size", String(pagination.pageSize));
    params.set("sort", sorting[0]?.id || "name");
    params.set("order", sorting[0]?.desc ? "desc" : "asc");

    if (debouncedSearch) params.set("search", debouncedSearch);
    else params.delete("search");

    router.replace(`?${params.toString()}`);
  }, [pagination, sorting, debouncedSearch, router]);

  const fetchData = useCallback(() => {
    const sortField = sorting.length > 0 ? sorting[0].id : "name";
    const sortOrder = sorting.length > 0 && sorting[0].desc ? "desc" : "asc";

    getTournaments(pagination.pageIndex + 1, pagination.pageSize, sortField, sortOrder, debouncedSearch).then(
      ({ data, total, limit }) => {
        setData(data);
        setTotalRecords(total);
        setTotalPages(Math.ceil(total / limit));
      },
    );
  }, [pagination, sorting, debouncedSearch]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    data,
    totalPages,
    totalRecords,
    pagination,
    onPaginationChange,
    sorting,
    onSortingChange,
    search,
    setSearch,
    columns: columns(fetchData, locale, t),
  };
}
