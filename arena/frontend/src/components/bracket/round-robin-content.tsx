import { useTranslations } from "next-intl";

import { Info } from "lucide-react";

import { ChangeFlash } from "@/components/bracket/change-flash";
import { LiveBadge } from "@/components/bracket/live-badge";
import { ParticipantNameWithMenu } from "@/components/bracket/participant-name-with-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { BracketMatchAthlete, BracketMatches, MATCH_STATUS, StandingRow, TieBreak } from "@/lib/interfaces";
import { cn, getUniqueAthletes } from "@/lib/utils";

type Medal = "gold" | "silver" | "bronze";

interface RoundRobinProps {
  bracketMatches: BracketMatches;
  standings?: StandingRow[] | null;
  medalByAthleteId?: Record<number, Medal>;
}

const MEDAL_CLASS: Record<Medal, string> = {
  gold: "bg-amber-400/25 text-amber-700 dark:text-amber-300",
  silver: "bg-slate-300/30 text-slate-700 dark:text-slate-200",
  bronze: "bg-orange-400/25 text-orange-700 dark:text-orange-300",
};

const TIE_BREAK_ORDER: TieBreak[] = [
  "head_to_head",
  "scored",
  "conceded",
  "ippon_for",
  "ippon_against",
  "wazaari_for",
  "wazaari_against",
];

// Separate borders (not collapsed): each cell owns its right/bottom edge, so the sticky
// column carries its borders along instead of leaving a gap the scrolled text shows through.
const CELL = "border-b border-r px-2 py-1";
const HEAD = `${CELL} border-t bg-muted text-center font-normal text-xs`;
const FIRST = "border-l";
// Sticky first column so names stay visible while the score matrix scrolls sideways.
const STICKY = "sticky left-0 z-10 bg-muted";

function pairKey(a?: number, b?: number) {
  if (a == null || b == null) return "";
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function shortName(athlete: BracketMatchAthlete | undefined, fallbackId: number) {
  return athlete ? `${athlete.last_name} ${athlete.first_name}` : `#${fallbackId}`;
}

/** How the table is read and how ties are broken. */
function StandingsInfo() {
  const t = useTranslations("RoundRobin");
  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
        aria-label={t("infoTitle")}
      >
        <Info className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2 text-xs" align="start">
        <p className="font-semibold text-sm">{t("infoTitle")}</p>
        <p>{t("legend")}</p>
        <p>{t("criteriaIntro")}</p>
        <ol className="list-decimal space-y-0.5 pl-4">
          {TIE_BREAK_ORDER.map((key) => (
            <li key={key}>{t(`tieBreak.${key}`)}</li>
          ))}
        </ol>
        <p className="text-muted-foreground">{t("criteriaOutro")}</p>
      </PopoverContent>
    </Popover>
  );
}

/** Position, coloured by medal; tapping shows what decided it when there was a tie. */
/** How far the group is: no place before the first result, "?" for a tie only once it is over. */
type GroupProgress = "not_started" | "running" | "finished";

function PlaceBadge({ row, medal, progress }: { row: StandingRow; medal?: Medal; progress: GroupProgress }) {
  const t = useTranslations("RoundRobin");
  const className = cn(
    "inline-flex min-w-7 items-center justify-center rounded px-1 font-mono font-semibold",
    medal && MEDAL_CLASS[medal],
  );
  if (progress === "not_started") return <span className={cn(className, "text-muted-foreground")}>–</span>;
  const unresolved = row.unresolved && progress === "finished";
  const label = (
    <>
      {row.position}
      {unresolved ? <span className="text-destructive">?</span> : row.tie_break ? <sup>*</sup> : null}
    </>
  );
  if (!unresolved && !row.tie_break) return <span className={className}>{label}</span>;
  return (
    <Popover>
      <PopoverTrigger className={cn(className, "cursor-pointer")}>{label}</PopoverTrigger>
      <PopoverContent className="w-auto max-w-64 p-3 text-xs">
        {unresolved ? t("unresolved") : t("tieBreakTitle", { criterion: t(`tieBreak.${row.tie_break as TieBreak}`) })}
      </PopoverContent>
    </Popover>
  );
}

function ScoreCell({ bm, rowId }: { bm: BracketMatches[number]; rowId: number }) {
  const status = bm.match.status;
  const s1 = bm.match.score_athlete1;
  const s2 = bm.match.score_athlete2;

  const rowIsAth1 = bm.match.athlete1?.id === rowId;
  const left = rowIsAth1 ? s1 : s2;
  const right = rowIsAth1 ? s2 : s1;
  const scoreText = status !== MATCH_STATUS.NOT_STARTED ? `${left ?? 0} : ${right ?? 0}` : "";

  return (
    <td className={cn(CELL, "relative font-mono whitespace-nowrap")}>
      <ChangeFlash signature={`${status}|${s1}|${s2}`} />
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-center gap-1">
        <div className="justify-self-center text-center">{scoreText}</div>
        {status === MATCH_STATUS.STARTED && <LiveBadge size="sm" className="justify-self-center sm:justify-self-end" />}
      </div>
    </td>
  );
}

/** Phone: the ranking alone, narrow enough for the screen; the score matrix follows below. */
function CompactStandings({
  standings,
  athletes,
  medalByAthleteId,
  progress,
}: {
  standings: StandingRow[];
  athletes: BracketMatchAthlete[];
  medalByAthleteId: Record<number, Medal>;
  progress: GroupProgress;
}) {
  const t = useTranslations("RoundRobin");
  const byId = new Map(athletes.map((a) => [a.id, a]));
  return (
    <table className="w-full border-separate border-spacing-0 text-sm sm:hidden">
      <thead>
        <tr>
          <th className={cn(HEAD, FIRST, "w-10")}>
            <StandingsInfo />
          </th>
          <th className={cn(HEAD, "text-left")} />
          <th className={HEAD}>{t("groupPointsShort")}</th>
          <th className={HEAD}>
            {t("winsShort")}-{t("drawsShort")}-{t("lossesShort")}
          </th>
          <th className={HEAD}>{t("score")}</th>
        </tr>
      </thead>
      <tbody>
        {standings.map((row) => (
          <tr key={row.athlete_id}>
            <td className={cn(CELL, FIRST, "text-center")}>
              <PlaceBadge row={row} medal={medalByAthleteId[row.athlete_id]} progress={progress} />
            </td>
            <td className={cn(CELL, "text-xs")}>{shortName(byId.get(row.athlete_id), row.athlete_id)}</td>
            <td className={cn(CELL, "text-center font-mono font-semibold")}>{row.points}</td>
            <td className={cn(CELL, "text-center font-mono whitespace-nowrap")}>
              {row.wins}-{row.draws}-{row.losses}
            </td>
            <td className={cn(CELL, "text-center font-mono whitespace-nowrap")}>
              {row.scored}:{row.conceded}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function RoundRobinContent({ bracketMatches, standings, medalByAthleteId = {} }: RoundRobinProps) {
  const t = useTranslations("RoundRobin");
  const athletes = getUniqueAthletes(bracketMatches);
  const standingById = new Map((standings ?? []).map((row) => [row.athlete_id, row]));
  const showStandings = standingById.size > 0;
  const bouts = bracketMatches.filter((bm) => bm.match.athlete1 && bm.match.athlete2);
  const finished = bouts.filter((bm) => bm.match.status === MATCH_STATUS.FINISHED).length;
  const progress: GroupProgress = finished === 0 ? "not_started" : finished === bouts.length ? "finished" : "running";
  // Standing columns live in the matrix on wider screens; phones get the compact table instead.
  const wide = "hidden sm:table-cell";

  const matchByPair = new Map<string, BracketMatches[number]>();
  for (const m of bracketMatches) {
    const key = pairKey(m.match.athlete1?.id, m.match.athlete2?.id);
    if (key) matchByPair.set(key, m);
  }

  return (
    <div className="space-y-3">
      {showStandings && standings && (
        <CompactStandings
          standings={standings}
          athletes={athletes}
          medalByAthleteId={medalByAthleteId}
          progress={progress}
        />
      )}
      {/* min-w-0 lets the centered scroller shrink to the screen so the table scrolls inside it. */}
      <div className="flex justify-center">
        <div className="min-w-0 max-w-full">
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className={cn(HEAD, STICKY, "text-left")}>
                    {showStandings && (
                      <span className="hidden sm:inline-flex">
                        <StandingsInfo />
                      </span>
                    )}
                  </th>
                  {athletes.map((a) => (
                    <th key={a.id} className={HEAD}>
                      <ParticipantNameWithMenu participant={a} />
                    </th>
                  ))}
                  {showStandings && (
                    <>
                      <th className={cn(HEAD, wide)} title={t("wins")}>
                        {t("winsShort")}
                      </th>
                      <th className={cn(HEAD, wide)} title={t("draws")}>
                        {t("drawsShort")}
                      </th>
                      <th className={cn(HEAD, wide)} title={t("groupPoints")}>
                        {t("groupPointsShort")}
                      </th>
                      <th className={cn(HEAD, wide)}>{t("score")}</th>
                      <th className={cn(HEAD, wide)} title={t("place")}>
                        {t("placeShort")}
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {athletes.map((rowAthlete) => {
                  const row = standingById.get(rowAthlete.id);
                  return (
                    <tr key={rowAthlete.id}>
                      <td className={cn(CELL, STICKY, "font-normal text-xs")}>
                        <ParticipantNameWithMenu participant={rowAthlete} />
                      </td>
                      {athletes.map((colAthlete) => {
                        if (rowAthlete.id === colAthlete.id) {
                          return (
                            <td key={colAthlete.id} className={cn(CELL, "text-center font-mono text-muted-foreground")}>
                              ×
                            </td>
                          );
                        }
                        const bm = matchByPair.get(pairKey(rowAthlete.id, colAthlete.id));
                        if (!bm) return <td key={colAthlete.id} className={CELL} />;
                        return <ScoreCell key={colAthlete.id} bm={bm} rowId={rowAthlete.id} />;
                      })}
                      {showStandings && (
                        <>
                          <td className={cn(CELL, wide, "text-center font-mono")}>{row?.wins}</td>
                          <td className={cn(CELL, wide, "text-center font-mono")}>{row?.draws}</td>
                          <td className={cn(CELL, wide, "text-center font-mono font-semibold")}>{row?.points}</td>
                          <td className={cn(CELL, wide, "text-center font-mono whitespace-nowrap")}>
                            {row ? `${row.scored}:${row.conceded}` : ""}
                          </td>
                          <td className={cn(CELL, wide, "text-center")}>
                            {row && (
                              <PlaceBadge row={row} medal={medalByAthleteId[rowAthlete.id]} progress={progress} />
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
