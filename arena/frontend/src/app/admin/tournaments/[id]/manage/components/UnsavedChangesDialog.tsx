import React from "react";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";

interface UnsavedChangesDialogProps {
  open: boolean;
  onDiscard: () => void;
  onCancel: () => void;
}

export default function UnsavedChangesDialog({ open, onDiscard, onCancel }: UnsavedChangesDialogProps) {
  const t = useTranslations("Manage");
  return (
    <Dialog open={open} onOpenChange={onCancel}>
      <DialogContent className="sm:max-w-sm">
        <DialogTitle>{t("unsaved.title")}</DialogTitle>
        <p className="text-sm">{t("unsaved.text")}</p>
        <DialogFooter>
          <Button onClick={onCancel} variant="outline">
            {t("cancel")}
          </Button>
          <Button onClick={onDiscard} variant="destructive">
            {t("unsaved.discard")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
