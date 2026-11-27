import { useTranslations } from "next-intl";

import { MoreHorizontal, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { BRACKET_STATUS, Bracket, Participant } from "@/lib/interfaces";
import { getBracketDisplayName } from "@/lib/utils";

interface BracketCardProps {
  bracket: Bracket;
  isSelected: boolean;
  onSelect: () => void;
  participants: Participant[];
  onDeleteBracket: (bracket: Bracket) => void;
  onEditBracket: (bracket: Bracket) => void;
}

export default function BracketCard({
  bracket,
  isSelected,
  onSelect,
  participants,
  onDeleteBracket,
  onEditBracket,
}: BracketCardProps) {
  const t = useTranslations("Manage");
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Card
          className={`cursor-pointer transition-all hover:shadow-md ${isSelected ? "ring-2 ring-primary" : ""}`}
          onClick={onSelect}
        >
          <CardHeader className="flex-row items-start justify-between gap-2 space-y-0 p-4 pb-2">
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base leading-snug">
                {getBracketDisplayName(bracket.category, bracket.group_id)}
              </CardTitle>
              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                <Users className="h-4 w-4" />
                <span>{participants.length}</span>
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-mr-2 -mt-1 h-8 w-8 shrink-0"
                  aria-label={t("actions")}
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                <DropdownMenuItem onClick={() => onEditBracket(bracket)}>{t("edit")}</DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDeleteBracket(bracket)}
                >
                  {t("delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={bracket.type === "single_elimination" ? "default" : "secondary"}>
                {t(`bracketType.${bracket.type}`)}
              </Badge>
              <Badge
                variant={
                  bracket.status === BRACKET_STATUS.PENDING
                    ? "secondary"
                    : bracket.status === BRACKET_STATUS.STARTED
                      ? "destructive"
                      : "outline"
                }
              >
                {t(`bracketStatus.${bracket.status}`)}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => onEditBracket(bracket)}>{t("edit")}</ContextMenuItem>
        <ContextMenuItem onClick={() => onDeleteBracket(bracket)}>{t("delete")}</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
