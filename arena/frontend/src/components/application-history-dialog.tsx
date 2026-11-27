"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface HistoryEvent {
  actor: string;
  action: string;
  comment?: string | null;
  created_at: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  events: HistoryEvent[];
}

export function ApplicationHistoryDialog({ open, onOpenChange, title, events }: Props) {
  const t = useTranslations("Coach");
  const tShell = useTranslations("Shell");
  const format = useFormatter();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("applications.history")}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tShell("noHistory")}</p>
        ) : (
          <ol className="space-y-3 border-l pl-4">
            {events.map((event, index) => (
              <li key={index} className="text-sm">
                <div className="text-xs text-muted-foreground">
                  {format.dateTime(new Date(event.created_at), { dateStyle: "short", timeStyle: "short" })}
                </div>
                <div>
                  <span className="font-medium">{event.actor}</span> · {t(`action.${event.action}`)}
                </div>
                {event.comment && <div className="text-muted-foreground">{event.comment}</div>}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
