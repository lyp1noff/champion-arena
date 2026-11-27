"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";

import { toast } from "sonner";

import { getBracketMatchesById, updateBracket } from "@/lib/api/brackets";
import { getTournamentBracketsById } from "@/lib/api/tournaments";
import { Bracket, BracketMatches, BracketType } from "@/lib/interfaces";

import ManageTournamentPage from "./ManageTournamentPage";

export default function Page() {
  const { id } = useParams();
  const tournamentId = Number(id);
  const t = useTranslations("Manage.toast");

  const [brackets, setBrackets] = useState<Bracket[]>([]);
  const [bracketMatches, setBracketMatches] = useState<BracketMatches>();
  const [selectedBracket, setSelectedBracket] = useState<Bracket | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getTournamentBracketsById(tournamentId, false)
      .then(setBrackets)
      .catch((err) => {
        console.error(err);
        toast.error(t("loadBracketsError"));
      });
  }, [tournamentId]);

  const fetchMatches = async (bracketId: number) => {
    setLoading(true);
    try {
      const matches = await getBracketMatchesById(bracketId);
      setBracketMatches(matches);
    } catch {
      toast.error(t("loadMatchesError"));
    } finally {
      setLoading(false);
    }
  };

  const refreshBracketsAndSelect = async (bracketId: number | null) => {
    const refreshed = await getTournamentBracketsById(tournamentId, false);
    setBrackets(refreshed);

    if (bracketId !== null) {
      const updated = refreshed.find((b) => b.id === bracketId) ?? null;
      setSelectedBracket(updated);
      if (updated) {
        await fetchMatches(updated.id);
      } else {
        setBracketMatches(undefined);
      }
    } else {
      setSelectedBracket(null);
      setBracketMatches(undefined);
    }
  };

  const handleSelect = async (bracket: Bracket | null) => {
    await refreshBracketsAndSelect(bracket?.id ?? null);
  };

  const handleSave = async (updated: { id: number; type: BracketType; group_id: number; category_id?: string }) => {
    setLoading(true);
    try {
      const formatted = {
        ...updated,
        category_id: updated.category_id ? parseInt(updated.category_id) : undefined,
      };
      await updateBracket(updated.id, formatted);
      toast.success(t("bracketSaved"));
      await refreshBracketsAndSelect(updated.id);
    } catch {
      toast.error(t("saveError"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ManageTournamentPage
      tournamentId={tournamentId}
      brackets={brackets}
      selectedBracket={selectedBracket}
      bracketMatches={bracketMatches}
      loading={loading}
      onSelectBracket={handleSelect}
      onSaveBracket={handleSave}
    />
  );
}
