import React from "react";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";

import { Participant } from "@/lib/interfaces";

interface DeleteParticipantDialogProps {
  open: boolean;
  onClose: () => void;
  participantToDelete: Participant | null;
  isLoading?: boolean;
  onConfirm: () => void;
}

export default function DeleteParticipantDialog({
  open,
  onClose,
  participantToDelete,
  isLoading = false,
  onConfirm,
}: DeleteParticipantDialogProps) {
  const t = useTranslations("Manage");
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{t("deleteParticipant.title")}</DialogTitle>
        <p className="text-sm">
          {t.rich("deleteParticipant.text", {
            name: `${participantToDelete?.last_name ?? ""} ${participantToDelete?.first_name ?? ""}`.trim(),
            strong: (chunks) => <strong>{chunks}</strong>,
          })}
        </p>
        <DialogFooter>
          <Button onClick={onClose} variant="outline" disabled={isLoading}>
            {t("cancel")}
          </Button>
          <Button onClick={onConfirm} variant="destructive" disabled={isLoading}>
            {isLoading ? t("deleting") : t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
