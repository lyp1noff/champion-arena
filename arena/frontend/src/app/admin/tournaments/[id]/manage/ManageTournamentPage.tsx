import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useTranslations } from "next-intl";

import BracketFormDialog from "@/app/admin/tournaments/[id]/manage/components/BracketFormDialog";
import {
  CreateBracketSchema,
  defaultBracketValues,
} from "@/app/admin/tournaments/[id]/manage/components/bracketSchema";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { ArrowLeft, Pencil, Plus, RefreshCw, Save, Settings2, Users } from "lucide-react";
import { toast } from "sonner";

import { BracketView, type Placement } from "@/components/bracket/bracket-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { WebSocketProvider } from "@/components/websocket-provider";

import {
  createBracket,
  createCategory,
  deleteBracket,
  getCategories,
  moveParticipant,
  regenerateBracket,
  reorderParticipants,
} from "@/lib/api/brackets";
import { finishMatch, startMatch, updateMatchScores } from "@/lib/api/matches";
import { deleteParticipant } from "@/lib/api/tournaments";
import { Bracket, BracketMatches, BracketType, Category, MATCH_STATUS, Participant } from "@/lib/interfaces";
import { cn, getBracketDisplayName } from "@/lib/utils";

import BracketCard from "./components/BracketCard";
import CreateCategoryDialog from "./components/CreateCategoryDialog";
import DeleteBracketDialog from "./components/DeleteBracketDialog";
import DeleteParticipantDialog from "./components/DeleteParticipantDialog";
import ParticipantsList from "./components/ParticipantsList";
import UnsavedChangesDialog from "./components/UnsavedChangesDialog";

interface Props {
  tournamentId: number;
  brackets: Bracket[];
  selectedBracket: Bracket | null;
  bracketMatches?: BracketMatches;
  loading: boolean;
  onSelectBracket: (bracket: Bracket | null) => Promise<void>;
  onSaveBracket: (updated: { id: number; type: BracketType; group_id: number; category_id?: string }) => Promise<void>;
}

export default function ManageTournamentPage({
  tournamentId,
  brackets,
  selectedBracket,
  bracketMatches,
  loading,
  onSelectBracket,
  onSaveBracket,
}: Props) {
  const t = useTranslations("Manage");
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [participantsOpen, setParticipantsOpen] = useState(false);
  // --- State ---
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [showCreateBracket, setShowCreateBracket] = useState(false);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [pendingBracketSwitch, setPendingBracketSwitch] = useState<{ target: Bracket | null } | null>(null);
  const [draggedParticipant, setDraggedParticipant] = useState<{ participant: Participant; bracketId: number } | null>(
    null,
  );
  const [settingsForm, setSettingsForm] = useState<Partial<CreateBracketSchema>>({
    ...defaultBracketValues,
  });
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [bracketToDelete, setBracketToDelete] = useState<Bracket | null>(null);
  const [bracketToTransfer, setBracketToTransfer] = useState<Bracket | null>(null);
  const [showDeleteParticipantDialog, setShowDeleteParticipantDialog] = useState(false);
  const [participantToDelete, setParticipantToDelete] = useState<Participant | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showMatchControl, setShowMatchControl] = useState(false);
  const [showBracketId, setShowBracketId] = useState(false);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, { s1: string; s2: string }>>({});
  const [matchActionId, setMatchActionId] = useState<string | null>(null);
  const [bracketsSearch, setBracketsSearch] = useState("");
  const selectedBracketRef = useRef<Bracket | null>(null);
  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);

  // --- Effects ---
  useEffect(() => {
    if (!selectedBracket) {
      setParticipants([]);
      setSettingsForm({
        ...defaultBracketValues,
      });
      return;
    }

    const matchedCategory = categories.find((c) => c.name === selectedBracket.category);

    setParticipants(selectedBracket.participants);

    setSettingsForm({
      category_id: matchedCategory?.id?.toString() ?? defaultBracketValues.category_id,
      group_id: selectedBracket.group_id ?? defaultBracketValues.group_id,
      type: selectedBracket.type ?? defaultBracketValues.type,
    });
  }, [categories, selectedBracket]);

  useEffect(() => {
    loadCategories();
  }, []);

  useEffect(() => {
    if (!bracketMatches) return;
    const next: Record<string, { s1: string; s2: string }> = {};
    for (const bm of bracketMatches) {
      next[bm.match.id] = {
        s1: bm.match.score_athlete1?.toString() ?? "0",
        s2: bm.match.score_athlete2?.toString() ?? "0",
      };
    }
    setScoreDrafts(next);
  }, [bracketMatches]);

  useEffect(() => {
    selectedBracketRef.current = selectedBracket;
  }, [selectedBracket]);

  const loadCategories = async () => {
    try {
      const categoriesData = await getCategories();
      setCategories(categoriesData);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };

  const filteredBrackets = useMemo(() => {
    const q = bracketsSearch.trim().toLowerCase();
    if (!q) return brackets;

    return brackets.filter((bracket) => {
      const displayName = getBracketDisplayName(bracket.category, bracket.group_id).toLowerCase();
      if (displayName.includes(q)) return true;

      return bracket.participants.some((participant) => {
        const firstName = participant.first_name.toLowerCase();
        const lastName = participant.last_name.toLowerCase();
        const coaches = participant.coaches_last_name.join(" ").toLowerCase();
        return firstName.includes(q) || lastName.includes(q) || coaches.includes(q);
      });
    });
  }, [brackets, bracketsSearch]);

  const selectedBracketPlacements = useMemo<Placement[]>(() => {
    if (!selectedBracket) return [];
    const placements: Placement[] = [];
    if (selectedBracket.place_1) placements.push({ place: 1, athlete: selectedBracket.place_1 });
    if (selectedBracket.place_2) placements.push({ place: 2, athlete: selectedBracket.place_2 });
    if (selectedBracket.place_3_a) placements.push({ place: 3, athlete: selectedBracket.place_3_a });
    if (selectedBracket.place_3_b) placements.push({ place: 3, athlete: selectedBracket.place_3_b });
    return placements;
  }, [selectedBracket]);

  const hasPendingChanges = useCallback(() => {
    if (!selectedBracket) return false;
    return JSON.stringify(participants) !== JSON.stringify(selectedBracket.participants);
  }, [participants, selectedBracket]);

  const refreshSelectedNow = useCallback(() => {
    const run = async () => {
      const current = selectedBracketRef.current;
      if (!current || hasPendingChanges()) return;

      if (refreshInFlightRef.current) {
        refreshQueuedRef.current = true;
        return;
      }

      refreshInFlightRef.current = true;
      try {
        await onSelectBracket(current);
      } finally {
        refreshInFlightRef.current = false;
        if (refreshQueuedRef.current) {
          refreshQueuedRef.current = false;
          void run();
        }
      }
    };

    void run();
  }, [hasPendingChanges, onSelectBracket]);

  const refreshSelectedFromWebSocket = useCallback(
    (bracketIds: number[]) => {
      if (!selectedBracketRef.current || !bracketIds.includes(selectedBracketRef.current.id)) return;
      void refreshSelectedNow();
    },
    [refreshSelectedNow],
  );

  const refreshSelected = async () => {
    if (!selectedBracket) return;
    await onSelectBracket(selectedBracket);
  };

  const handleStartMatch = async (matchId: string) => {
    setMatchActionId(matchId);
    try {
      await startMatch(matchId);
      await refreshSelected();
      toast.success(t("toast.matchStarted"));
    } catch (error) {
      console.error(error);
      toast.error(t("toast.matchStartError"));
    } finally {
      setMatchActionId(null);
    }
  };

  const handleSaveScores = async (matchId: string) => {
    const draft = scoreDrafts[matchId];
    if (!draft) return;
    setMatchActionId(matchId);
    try {
      await updateMatchScores(matchId, {
        score_athlete1: Number(draft.s1),
        score_athlete2: Number(draft.s2),
      });
      await refreshSelected();
      toast.success(t("toast.scoresUpdated"));
    } catch (error) {
      console.error(error);
      toast.error(t("toast.scoresError"));
    } finally {
      setMatchActionId(null);
    }
  };

  /** winnerId null is a draw (round robin only). */
  const handleFinishMatch = async (matchId: string, winnerId: number | null | undefined) => {
    const draft = scoreDrafts[matchId];
    if (!draft || winnerId === undefined) return;
    setMatchActionId(matchId);
    try {
      await finishMatch(matchId, {
        score_athlete1: Number(draft.s1),
        score_athlete2: Number(draft.s2),
        winner_id: winnerId,
      });
      await refreshSelected();
      toast.success(t("toast.matchFinished"));
    } catch (error) {
      console.error(error);
      toast.error(t("toast.matchFinishError"));
    } finally {
      setMatchActionId(null);
    }
  };

  // --- Drag and Drop ---
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const handleDragStart = (event: DragStartEvent) => {
    const [bracketId, seed] = event.active.id.toString().split("-");
    const bracket = brackets.find((b) => b.id === Number(bracketId));
    const participant = bracket?.participants.find((p) => p.seed === Number(seed));
    if (participant && bracket) {
      setDraggedParticipant({ participant, bracketId: Number(bracketId) });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggedParticipant(null);
    const { active, over } = event;
    if (!over) return;
    const [activeBracketId, activeSeed] = active.id.toString().split("-");
    const [overBracketId, overSeed] = over.id.toString().split("-");
    if (!selectedBracket || selectedBracket.id !== Number(activeBracketId)) return;
    if (activeBracketId === overBracketId) {
      const oldIndex = participants.findIndex((p) => p.seed === Number(activeSeed));
      const newIndex = participants.findIndex((p) => p.seed === Number(overSeed));
      if (oldIndex !== newIndex) {
        const reordered = arrayMove(participants, oldIndex, newIndex).map((p, idx) => ({ ...p, seed: idx + 1 }));
        setParticipants(reordered);
      }
    }
  };

  const handleBracketSelect = async (bracket: Bracket | null) => {
    if (hasPendingChanges()) {
      setPendingBracketSwitch({ target: bracket });
      setShowUnsavedDialog(true);
    } else {
      await onSelectBracket(bracket);
    }
  };

  const confirmSwitch = async () => {
    setShowUnsavedDialog(false);
    if (pendingBracketSwitch) {
      await onSelectBracket(pendingBracketSwitch.target);
      setPendingBracketSwitch(null);
    }
  };
  const cancelSwitch = () => {
    setShowUnsavedDialog(false);
    setPendingBracketSwitch(null);
  };

  // --- Save/Regenerate ---
  const handleSave = async () => {
    if (!selectedBracket) {
      toast.error(t("toast.noBracket"));
      return;
    }
    try {
      const participantUpdates = participants.map((p, idx) => ({ participant_id: p.id, new_seed: idx + 1 }));
      const participantsData = { bracket_id: selectedBracket.id, participant_updates: participantUpdates };
      await reorderParticipants(participantsData);
      await regenerateBracket(selectedBracket.id);
      toast.success(t("toast.saved"));
      await onSelectBracket(selectedBracket);
    } catch {
      toast.error(t("toast.saveError"));
    }
  };

  // --- Dialog Handlers ---
  const handleCreateBracket = async (data: CreateBracketSchema) => {
    try {
      const bracketData = {
        tournament_id: tournamentId,
        category_id: Number(data.category_id),
        group_id: data.group_id,
        type: data.type,
      };
      const newBracketObj = await createBracket(bracketData);
      toast.success(t("toast.created"));
      await onSelectBracket(newBracketObj);
    } catch {
      toast.error(t("toast.createError"));
    }
  };

  const handleRegenerate = async () => {
    if (!selectedBracket) return;
    try {
      await regenerateBracket(selectedBracket.id);
      toast.success(t("toast.regenerated"));
      await onSelectBracket(selectedBracket);
    } catch {
      toast.error(t("toast.regenerateError"));
    }
  };

  // --- Edit Bracket Handler ---
  const handleEditBracket = async (bracket: Bracket) => {
    if (!selectedBracket || selectedBracket.id !== bracket.id) {
      await onSelectBracket(bracket);
    }
    setShowSettings(true);
  };

  // --- Delete Bracket Handler ---
  const handleDeleteBracket = (bracket: Bracket) => {
    setBracketToDelete(bracket);
    setShowDeleteDialog(true);
  };

  const handleBracketConfirmDelete = async () => {
    if (!bracketToDelete) {
      toast.error(t("toast.noBracket"));
      return;
    }

    setShowDeleteDialog(false);

    try {
      await deleteBracket(bracketToDelete.id, bracketToTransfer ? { target_bracket_id: bracketToTransfer.id } : {});
      toast.success(t("toast.deleted"));

      await onSelectBracket(bracketToTransfer ?? null);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : t("toast.deleteError"));
    } finally {
      setBracketToDelete(null);
      setBracketToTransfer(null);
    }
  };

  const handleCancelDelete = () => {
    setShowDeleteDialog(false);
    setBracketToDelete(null);
    setBracketToTransfer(null);
  };

  // --- Move Participant Handler ---
  const handleMoveParticipant = async (participant: Participant, targetBracketId: number) => {
    if (!selectedBracket) return;
    try {
      const moveData = {
        participant_id: participant.id,
        from_bracket_id: selectedBracket.id,
        to_bracket_id: targetBracketId,
      };
      await moveParticipant(moveData);
      const targetBracket = brackets.find((b) => b.id === targetBracketId);
      toast.success(
        t("toast.moved", { bracket: getBracketDisplayName(targetBracket?.category, targetBracket?.group_id) }),
      );
      await onSelectBracket(selectedBracket);
    } catch (e: unknown) {
      if (e instanceof Error) {
        toast.error(e.message);
      } else {
        toast.error(t("toast.moveError"));
      }
    }
  };

  // --- Delete Participant Handler ---
  const handleDeleteParticipant = (participant: Participant) => {
    setParticipantToDelete(participant);
    setShowDeleteParticipantDialog(true);
  };

  const handleCompetitorConfirmDelete = async () => {
    if (!participantToDelete) return;
    setIsDeleting(true);
    try {
      await deleteParticipant(participantToDelete.id);
      toast.success(t("toast.participantDeleted"));
      setShowDeleteParticipantDialog(false);
      await onSelectBracket(selectedBracket);
    } catch {
      toast.error(t("toast.participantDeleteError"));
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Render ---
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      {/* Fills the viewport below the site header, the mobile shell bar and the tournament tabs.
          Phones show either the bracket list or the selected bracket; participants open in a sheet. */}
      <div className="flex h-[calc(100dvh-12.5rem-2px)] gap-4 p-4 lg:h-[calc(100dvh-9.5rem-1px)]">
        {/* Left Column - Brackets List */}
        <div
          className={cn(
            "h-full w-full flex-col gap-3 lg:flex lg:w-72 lg:shrink-0 2xl:w-80",
            selectedBracket ? "hidden" : "flex",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {t("brackets")} <span className="font-normal text-muted-foreground">{brackets.length}</span>
            </h2>
            <Button size="sm" onClick={() => setShowCreateBracket(true)}>
              <Plus className="h-4 w-4" />
              {t("newBracket")}
            </Button>
          </div>
          <Input value={bracketsSearch} onChange={(e) => setBracketsSearch(e.target.value)} placeholder={t("search")} />
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-3 p-1">
              {filteredBrackets.map((bracket) => (
                <BracketCard
                  key={bracket.id}
                  bracket={bracket}
                  isSelected={selectedBracket?.id === bracket.id}
                  onSelect={() => handleBracketSelect(bracket)}
                  participants={bracket.participants}
                  onDeleteBracket={handleDeleteBracket}
                  onEditBracket={handleEditBracket}
                />
              ))}
              {filteredBrackets.length === 0 && (
                <div className="px-2 py-1 text-sm text-muted-foreground">{t("noBrackets")}</div>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Middle Column - Bracket Preview */}

        <WebSocketProvider tournamentId={tournamentId.toString()} onBracketsUpdated={refreshSelectedFromWebSocket}>
          <div
            className={cn(
              "h-full min-w-0 flex-1 flex-col gap-3 overflow-auto lg:flex",
              selectedBracket ? "flex" : "hidden",
            )}
          >
            {selectedBracket ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-ml-2 shrink-0 lg:hidden"
                    aria-label={t("backToList")}
                    onClick={() => handleBracketSelect(null)}
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </Button>
                  <h2 className="min-w-48 flex-1 truncate text-lg font-semibold lg:pl-1">
                    {getBracketDisplayName(selectedBracket.category, selectedBracket.group_id)}
                    {showBracketId && (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">#{selectedBracket.id}</span>
                    )}
                  </h2>
                  <div className="ml-auto flex shrink-0 gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      className="relative lg:hidden"
                      aria-label={t("participants")}
                      onClick={() => setParticipantsOpen(true)}
                    >
                      <Users className="h-4 w-4" />
                      {hasPendingChanges() && (
                        <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive" />
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={t("settings")}
                      title={t("settings")}
                      onClick={() => setShowSettings(true)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="icon" aria-label={t("viewOptions")} title={t("viewOptions")}>
                          <Settings2 className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>{t("viewOptions")}</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuCheckboxItem
                          checked={showMatchControl}
                          onCheckedChange={(checked) => setShowMatchControl(Boolean(checked))}
                        >
                          {t("matchControl")}
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem
                          checked={showBracketId}
                          onCheckedChange={(checked) => setShowBracketId(Boolean(checked))}
                        >
                          {t("showId")}
                        </DropdownMenuCheckboxItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button
                      variant="outline"
                      onClick={handleRegenerate}
                      disabled={loading}
                      className="max-2xl:w-9 max-2xl:px-0"
                      aria-label={t("regenerate")}
                      title={t("regenerate")}
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span className="hidden 2xl:inline">{t("regenerate")}</span>
                    </Button>
                    <Button
                      onClick={handleSave}
                      disabled={loading}
                      className="max-2xl:w-9 max-2xl:px-0"
                      aria-label={t("saveRegenerate")}
                      title={t("saveRegenerate")}
                    >
                      <Save className="h-4 w-4" />
                      <span className="hidden 2xl:inline">{t("saveRegenerate")}</span>
                    </Button>
                  </div>
                </div>
                <Card className="flex min-h-64 flex-1 flex-col overflow-auto">
                  <CardContent className="h-full flex-1 p-0">
                    <ScrollArea
                      className={cn(
                        "h-full w-full",
                        // Round robin scrolls its own table sideways (sticky name column); Radix's
                        // table-display wrapper would let it grow and scroll the whole card instead.
                        selectedBracket.type === "round_robin" && "[&_[data-radix-scroll-area-viewport]>div]:!block",
                      )}
                    >
                      <div className="h-full w-full p-4 sm:p-6">
                        <BracketView
                          matches={bracketMatches ?? []}
                          bracketType={selectedBracket.type}
                          placements={selectedBracketPlacements}
                          standings={selectedBracket.standings}
                        />
                      </div>
                      <ScrollBar orientation="horizontal" />
                      <ScrollBar orientation="vertical" />
                    </ScrollArea>
                  </CardContent>
                </Card>
                {showMatchControl && (
                  <Card className="shrink-0">
                    <CardHeader className="p-4 pb-2">
                      <CardTitle className="text-base">{t("matchControl")}</CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 pt-0">
                      <div className="max-h-72 space-y-3 overflow-auto">
                        {(bracketMatches ?? []).map((bm) => {
                          const draft = scoreDrafts[bm.match.id] ?? { s1: "0", s2: "0" };
                          const athlete1 = bm.match.athlete1;
                          const athlete2 = bm.match.athlete2;
                          const disabled = matchActionId === bm.match.id;
                          const started = bm.match.status === MATCH_STATUS.STARTED;
                          return (
                            <div key={bm.id} className="space-y-2 rounded-md border p-3">
                              <div className="text-xs text-muted-foreground">
                                {t("matchMeta", { round: bm.round_number, position: bm.position })} ·{" "}
                                {t(`matchStatus.${bm.match.status}`)}
                              </div>
                              <div className="grid grid-cols-[1fr_4.5rem] items-center gap-2 text-sm">
                                <span className="truncate">
                                  {athlete1 ? `${athlete1.last_name} ${athlete1.first_name}` : t("tbd")}
                                </span>
                                <Input
                                  type="number"
                                  inputMode="numeric"
                                  value={draft.s1}
                                  onChange={(e) =>
                                    setScoreDrafts((prev) => ({
                                      ...prev,
                                      [bm.match.id]: { ...draft, s1: e.target.value },
                                    }))
                                  }
                                />
                                <span className="truncate">
                                  {athlete2 ? `${athlete2.last_name} ${athlete2.first_name}` : t("tbd")}
                                </span>
                                <Input
                                  type="number"
                                  inputMode="numeric"
                                  value={draft.s2}
                                  onChange={(e) =>
                                    setScoreDrafts((prev) => ({
                                      ...prev,
                                      [bm.match.id]: { ...draft, s2: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={disabled || bm.match.status !== MATCH_STATUS.NOT_STARTED}
                                  onClick={() => handleStartMatch(bm.match.id)}
                                >
                                  {t("start")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={disabled || !started}
                                  onClick={() => handleSaveScores(bm.match.id)}
                                >
                                  {t("saveScore")}
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={disabled || !started || !athlete1}
                                  onClick={() => handleFinishMatch(bm.match.id, athlete1?.id)}
                                >
                                  {t("winner", { name: athlete1?.last_name ?? "1" })}
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={disabled || !started || !athlete2}
                                  onClick={() => handleFinishMatch(bm.match.id, athlete2?.id)}
                                >
                                  {t("winner", { name: athlete2?.last_name ?? "2" })}
                                </Button>
                                {selectedBracket.type === "round_robin" && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={disabled || !started || !athlete1 || !athlete2}
                                    onClick={() => handleFinishMatch(bm.match.id, null)}
                                  >
                                    {t("draw")}
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-muted-foreground">{t("selectBracket")}</div>
            )}
          </div>
        </WebSocketProvider>

        {/* Right Column - Participants (desktop) */}
        <div className="hidden h-full w-72 shrink-0 flex-col lg:flex 2xl:w-80">
          {selectedBracket ? (
            <Card className="flex max-h-full flex-1 flex-col overflow-hidden">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  {t("participants")}
                  <span className="font-normal text-muted-foreground">{participants.length}</span>
                  {hasPendingChanges() && (
                    <span className="text-xs font-normal text-destructive">{t("unsavedChanges")}</span>
                  )}
                </CardTitle>
                <div className="text-xs text-muted-foreground">{t("dragHint")}</div>
              </CardHeader>
              <CardContent className="min-h-0 flex-1 overflow-auto p-0">
                {isDesktop && (
                  <ParticipantsList
                    participants={participants}
                    bracketId={selectedBracket.id}
                    eligibleBrackets={brackets}
                    onMoveParticipant={handleMoveParticipant}
                    onDeleteParticipant={handleDeleteParticipant}
                  />
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-1 items-center justify-center text-center text-muted-foreground">
              {t("selectBracket")}
            </div>
          )}
        </div>
      </div>

      {/* Participants on phones: same list in a bottom sheet (reorder is desktop-only, long-press opens actions). */}
      {!isDesktop && selectedBracket && (
        <Sheet open={participantsOpen} onOpenChange={setParticipantsOpen}>
          <SheetContent side="bottom" className="p-0">
            <SheetHeader className="border-b p-4 pr-10">
              <SheetTitle className="text-base">
                {t("participants")} <span className="font-normal text-muted-foreground">{participants.length}</span>
              </SheetTitle>
              <SheetDescription className="text-xs">{t("longPressHint")}</SheetDescription>
            </SheetHeader>
            <ParticipantsList
              participants={participants}
              bracketId={selectedBracket.id}
              eligibleBrackets={brackets}
              onMoveParticipant={handleMoveParticipant}
              onDeleteParticipant={handleDeleteParticipant}
            />
          </SheetContent>
        </Sheet>
      )}
      <DragOverlay>
        {draggedParticipant && (
          <ParticipantsList participants={[draggedParticipant.participant]} bracketId={draggedParticipant.bracketId} />
        )}
      </DragOverlay>
      {/* Dialogs */}
      <BracketFormDialog
        open={showCreateBracket}
        onClose={() => setShowCreateBracket(false)}
        onSubmit={handleCreateBracket}
        categories={categories}
        loadCategories={() => loadCategories()}
      />
      <BracketFormDialog
        open={showSettings}
        onClose={() => setShowSettings(false)}
        mode="edit"
        categories={categories}
        initialValues={settingsForm}
        onSubmit={async (data) => {
          if (!selectedBracket) return;
          await onSaveBracket({ id: selectedBracket.id, ...data });
        }}
        loadCategories={() => loadCategories()}
      />
      <CreateCategoryDialog
        open={showCreateCategory}
        onClose={() => setShowCreateCategory(false)}
        onCreate={async (data) => {
          await createCategory(data);
          toast.success(t("toast.categoryCreated"));
          setCategories(await getCategories());
        }}
      />
      <UnsavedChangesDialog open={showUnsavedDialog} onDiscard={confirmSwitch} onCancel={cancelSwitch} />
      <DeleteBracketDialog
        open={showDeleteDialog}
        onClose={handleCancelDelete}
        bracketToDelete={bracketToDelete}
        brackets={brackets}
        bracketToTransfer={bracketToTransfer}
        setBracketToTransfer={setBracketToTransfer}
        onConfirm={handleBracketConfirmDelete}
      />
      <DeleteParticipantDialog
        open={showDeleteParticipantDialog}
        onClose={() => setShowDeleteParticipantDialog(false)}
        participantToDelete={participantToDelete}
        isLoading={isDeleting}
        onConfirm={handleCompetitorConfirmDelete}
      />
    </DndContext>
  );
}
