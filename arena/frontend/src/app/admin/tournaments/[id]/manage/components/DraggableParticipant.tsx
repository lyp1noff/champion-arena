import React, { useState } from "react";

import { useTranslations } from "next-intl";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronsUpDown, GripVertical } from "lucide-react";

import ParticipantMiniCard from "@/components/participant-mini-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { Bracket, Participant } from "@/lib/interfaces";
import { getBracketDisplayName } from "@/lib/utils";

interface DraggableParticipantProps {
  participant: Participant;
  bracketId: number;
  isDragging?: boolean;
  eligibleBrackets?: Bracket[];
  onMoveParticipant?: (participant: Participant, targetBracketId: number) => void;
  onDeleteParticipant?: (participant: Participant) => void;
}

export default function DraggableParticipant({
  participant,
  bracketId,
  isDragging = false,
  eligibleBrackets = [],
  onMoveParticipant,
  onDeleteParticipant,
}: DraggableParticipantProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: `${bracketId}-${participant.seed}`,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const t = useTranslations("Manage");
  const [selectedBracket, setSelectedBracket] = useState<Bracket | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);

  const filteredBrackets = eligibleBrackets.filter((b) => b.id !== bracketId);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={setNodeRef}
          style={style}
          className={`flex items-center gap-2 p-1.5 bg-background border rounded-md cursor-move hover:bg-accent transition-colors ${
            isDragging ? "shadow-lg" : ""
          }`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4 text-muted-foreground" />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-xs truncate">
              {participant.last_name} {participant.first_name}
            </div>
            <div className="text-xs text-muted-foreground truncate">{participant.coaches_last_name?.join(", ")}</div>
          </div>
          <Badge variant="secondary" className="text-xs">
            #{participant.seed}
          </Badge>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-72 max-w-[calc(100vw-2rem)]">
        <div className="px-2 pt-2 pb-1">
          <ParticipantMiniCard participant={participant} />
        </div>
        <ContextMenuSeparator />
        <div className="flex items-center gap-2 px-2 py-2">
          <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" size="sm" className="w-full justify-between">
                <span className="truncate">
                  {selectedBracket
                    ? getBracketDisplayName(selectedBracket.category, selectedBracket.group_id)
                    : t("participant.selectBracket")}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-0">
              <Command>
                <CommandInput placeholder={t("participant.searchBrackets")} />
                <CommandList>
                  <CommandEmpty>{t("noBrackets")}</CommandEmpty>
                  <CommandGroup>
                    {filteredBrackets.map((bracket) => (
                      <CommandItem
                        key={bracket.id}
                        value={getBracketDisplayName(bracket.category, bracket.group_id)}
                        onSelect={() => {
                          setSelectedBracket(bracket);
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
          <Button
            size="sm"
            className="px-3 py-1"
            disabled={!selectedBracket}
            onClick={() => {
              if (onMoveParticipant && selectedBracket) {
                onMoveParticipant(participant, selectedBracket.id);
                setSelectedBracket(null);
              }
            }}
          >
            {t("participant.move")}
          </Button>
        </div>
        <div className="flex items-center gap-2 px-2 pb-2">
          <Button
            size="sm"
            variant="destructive"
            className="px-3 py-1 w-full"
            onClick={() => {
              if (onDeleteParticipant) {
                onDeleteParticipant(participant);
              }
            }}
          >
            {t("delete")}
          </Button>
        </div>
      </ContextMenuContent>
    </ContextMenu>
  );
}
