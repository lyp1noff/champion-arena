import React, { useState } from "react";

import { useTranslations } from "next-intl";

import { ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { Bracket } from "@/lib/interfaces";
import { getBracketDisplayName } from "@/lib/utils";

interface DeleteBracketDialogProps {
  open: boolean;
  onClose: () => void;
  bracketToDelete: Bracket | null;
  brackets: Bracket[];
  bracketToTransfer: Bracket | null;
  setBracketToTransfer: (id: Bracket | null) => void;
  onConfirm: () => void;
}

export default function DeleteBracketDialog({
  open,
  onClose,
  bracketToDelete,
  brackets,
  bracketToTransfer,
  setBracketToTransfer,
  onConfirm,
}: DeleteBracketDialogProps) {
  const t = useTranslations("Manage.deleteBracket");
  const tm = useTranslations("Manage");
  const [popoverOpen, setPopoverOpen] = useState(false);
  const selectedBracket = brackets.find((b) => b.id === bracketToTransfer?.id) || null;
  const filteredBrackets = bracketToDelete ? brackets.filter((b) => b.id !== bracketToDelete.id) : brackets;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{t("title")}</DialogTitle>
        {bracketToDelete && (
          <DialogDescription>
            {getBracketDisplayName(bracketToDelete.category, bracketToDelete.group_id)}
          </DialogDescription>
        )}
        {bracketToDelete && bracketToDelete.participants.length > 0 ? (
          <div className="space-y-4">
            <p className="text-sm">{t("hasParticipants", { count: bracketToDelete.participants.length })}</p>
            <div className="space-y-2">
              <Label>{t("transferTo")}</Label>
              <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between">
                    <span className="truncate">
                      {selectedBracket
                        ? getBracketDisplayName(selectedBracket.category, selectedBracket.group_id)
                        : tm("participant.selectBracket")}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                  <Command>
                    <CommandInput placeholder={tm("participant.searchBrackets")} />
                    <CommandList>
                      <CommandEmpty>{tm("noBrackets")}</CommandEmpty>
                      <CommandGroup>
                        {filteredBrackets.map((bracket) => (
                          <CommandItem
                            key={bracket.id}
                            value={getBracketDisplayName(bracket.category, bracket.group_id)}
                            onSelect={() => {
                              setBracketToTransfer(bracket);
                              setPopoverOpen(false);
                            }}
                          >
                            {getBracketDisplayName(bracket.category, bracket.group_id)}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <DialogFooter>
              <Button onClick={onClose} variant="outline">
                {tm("cancel")}
              </Button>
              <Button onClick={onConfirm} disabled={!bracketToTransfer} variant="destructive">
                {t("transferAndDelete")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">{t("confirmEmpty")}</p>
            <DialogFooter>
              <Button onClick={onClose} variant="outline">
                {tm("cancel")}
              </Button>
              <Button onClick={onConfirm} variant="destructive">
                {tm("delete")}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
