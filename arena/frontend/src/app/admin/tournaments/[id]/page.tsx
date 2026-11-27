"use client";

import { useEffect, useMemo, useState } from "react";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useParams } from "next/navigation";

import { ExternalLink, FileDown, Pencil } from "lucide-react";
import { toast } from "sonner";

import { ExportedFileActions } from "@/components/exported-file-actions";
import { Page } from "@/components/shell/page";
import TournamentCard from "@/components/tournament-card";
import { TournamentForm } from "@/components/tournament-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { downloadTournamentPdf, getTournamentBracketsById, getTournamentById } from "@/lib/api/tournaments";
import type { TournamentExportMode } from "@/lib/api/tournaments";
import { Bracket, Tournament } from "@/lib/interfaces";

export default function TournamentAdminPage() {
  const t = useTranslations("AdminTournaments");
  const tPublic = useTranslations("TournamentPage");
  const locale = useLocale();
  const params = useParams();
  const tournamentId = Number(params?.id);

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [brackets, setBrackets] = useState<Bracket[]>([]);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [exportingMode, setExportingMode] = useState<TournamentExportMode | null>(null);
  const [exportedFile, setExportedFile] = useState<File | null>(null);

  useEffect(() => {
    if (!tournamentId) return;
    Promise.all([getTournamentById(tournamentId), getTournamentBracketsById(tournamentId)])
      .then(([tournamentData, bracketsData]) => {
        setTournament(tournamentData);
        setBrackets(bracketsData);
      })
      .catch(() => null);
  }, [tournamentId]);

  const stats = useMemo(() => {
    const uniqueIds = new Set<number>();
    const participantsCount = brackets.reduce((acc, b) => {
      for (const p of b.participants) uniqueIds.add(p.athlete_id);
      return acc + b.participants.length;
    }, 0);
    return {
      participantsCount,
      uniqueParticipantsCount: uniqueIds.size,
      categoriesCount: brackets.length,
    };
  }, [brackets]);

  const exportFile = async (mode: TournamentExportMode) => {
    setExportingMode(mode);
    setExportedFile(null);

    try {
      await toast.promise(
        (async () => {
          setExportedFile(await downloadTournamentPdf(tournamentId, mode));
        })(),
        {
          loading: t("exportLoading"),
          success: t("exportDone"),
          error: (error) => t("exportError", { error: String(error) }),
        },
      );
    } finally {
      setExportingMode(null);
    }
  };

  if (!tournamentId) return null;

  return (
    <Page>
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <TournamentCard
            tournament={tournament}
            locale={locale}
            unknownLocation={tPublic("unknownLocation")}
            applicationsCount={tPublic("applicationsCount", { count: stats.participantsCount })}
            participantsCount={tPublic("participantsCount", { count: stats.uniqueParticipantsCount })}
            categoriesCount={tPublic("categoriesCount", { count: stats.categoriesCount })}
          />

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href={`/tournaments/${tournamentId}`}>
                <ExternalLink className="h-4 w-4" />
                {t("publicPage")}
              </Link>
            </Button>
            <Button variant="outline" onClick={() => setIsEditOpen(true)}>
              <Pencil className="h-4 w-4" />
              {t("edit")}
            </Button>
          </div>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{t("exportToFile")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button variant="outline" disabled={exportingMode !== null} onClick={() => exportFile("filled")}>
              <FileDown className="h-4 w-4" />
              {t("exportFilled")}
            </Button>
            <Button variant="outline" disabled={exportingMode !== null} onClick={() => exportFile("manual")}>
              <FileDown className="h-4 w-4" />
              {t("exportManual")}
            </Button>
            {exportedFile && <ExportedFileActions file={exportedFile} />}
          </CardContent>
        </Card>
      </div>

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogTitle>{t("edit")}</DialogTitle>
          {tournament && (
            <TournamentForm
              tournamentId={tournament.id}
              onSuccess={() => {
                setIsEditOpen(false);
                getTournamentById(tournament.id)
                  .then(setTournament)
                  .catch(() => null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
