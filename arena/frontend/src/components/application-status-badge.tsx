import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

export type ApplicationStatusValue = "pending" | "approved" | "returned" | "rejected" | "withdrawn";

const STATUS_CLASS: Record<ApplicationStatusValue, string> = {
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  returned: "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-400",
  rejected: "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400",
  withdrawn: "border-border bg-muted text-muted-foreground",
};

export function ApplicationStatusBadge({ status, className }: { status: ApplicationStatusValue; className?: string }) {
  const t = useTranslations("Coach.status");
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium",
        STATUS_CLASS[status],
        className,
      )}
    >
      {t(status)}
    </span>
  );
}
