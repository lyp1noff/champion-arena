import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BracketMatch, MATCH_STATUS } from "@/lib/interfaces";
import { useI18n } from "@/lib/i18n";
import { Techniques, techniquePoints } from "@/lib/techniques";

const TECHNIQUE_KEYS = ["yuko", "wazaari", "ippon"] as const;
type TechniqueInputs = Record<(typeof TECHNIQUE_KEYS)[number], string>;
const EMPTY_INPUTS: TechniqueInputs = { yuko: "", wazaari: "", ippon: "" };

function inputsFrom(match: BracketMatch["match"], side: 1 | 2): TechniqueInputs {
  const values = TECHNIQUE_KEYS.map((key) => match[`${key}_athlete${side}`]);
  if (values.some((value) => value == null)) return EMPTY_INPUTS;
  const [yuko, wazaari, ippon] = values.map(String);
  return { yuko, wazaari, ippon };
}

function parseInputs(inputs: TechniqueInputs): Techniques | null {
  const [yuko, wazaari, ippon] = TECHNIQUE_KEYS.map((key) => (inputs[key] === "" ? 0 : Number(inputs[key])));
  if (![yuko, wazaari, ippon].every((value) => Number.isInteger(value) && value >= 0)) return null;
  return { yuko, wazaari, ippon };
}

interface BracketResultsProps {
  matches: BracketMatch[];
  loading: boolean;
  /** Round robin: a bout may be corrected to a draw. */
  allowDraw?: boolean;
  onCorrect: (
    match: BracketMatch,
    score1: number,
    score2: number,
    winnerId: number | null,
    techniques?: [Techniques, Techniques],
  ) => Promise<void>;
}

function athleteName(athlete: BracketMatch["match"]["athlete1"]): string {
  return athlete ? `${athlete.last_name} ${athlete.first_name}` : "—";
}

const DRAW = "draw";

export function BracketResults({ matches, loading, allowDraw = false, onCorrect }: BracketResultsProps) {
  const { t } = useI18n();
  const finishedMatches = useMemo(
    () => matches.filter(({ match }) => match.status === MATCH_STATUS.FINISHED && match.athlete1 && match.athlete2),
    [matches],
  );
  const [selected, setSelected] = useState<BracketMatch | null>(null);
  const [score1, setScore1] = useState("0");
  const [score2, setScore2] = useState("0");
  const [tech1, setTech1] = useState<TechniqueInputs>(EMPTY_INPUTS);
  const [tech2, setTech2] = useState<TechniqueInputs>(EMPTY_INPUTS);
  const [winnerId, setWinnerId] = useState("");
  // Once any count is typed, the scores follow the counts.
  const usesTechniques = [tech1, tech2].some((inputs) => TECHNIQUE_KEYS.some((key) => inputs[key] !== ""));
  const parsedTech1 = parseInputs(tech1);
  const parsedTech2 = parseInputs(tech2);
  const [error, setError] = useState("");

  const openEditor = (bracketMatch: BracketMatch) => {
    setSelected(bracketMatch);
    setScore1(String(bracketMatch.match.score_athlete1 ?? 0));
    setScore2(String(bracketMatch.match.score_athlete2 ?? 0));
    setTech1(inputsFrom(bracketMatch.match, 1));
    setTech2(inputsFrom(bracketMatch.match, 2));
    setWinnerId(bracketMatch.match.winner_id != null ? String(bracketMatch.match.winner_id) : allowDraw ? DRAW : "");
    setError("");
  };

  const closeEditor = () => {
    if (!loading) setSelected(null);
  };

  const save = async () => {
    if (!selected) return;
    if (usesTechniques && (!parsedTech1 || !parsedTech2)) {
      setError(t("brackets.resultInvalid"));
      return;
    }
    const techniques: [Techniques, Techniques] | undefined =
      usesTechniques && parsedTech1 && parsedTech2 ? [parsedTech1, parsedTech2] : undefined;
    const parsedScore1 = techniques ? techniquePoints(techniques[0]) : Number(score1);
    const parsedScore2 = techniques ? techniquePoints(techniques[1]) : Number(score2);
    const parsedWinnerId = winnerId === DRAW ? null : Number(winnerId);
    if (
      ![parsedScore1, parsedScore2].every(Number.isInteger) ||
      (parsedWinnerId !== null && !Number.isInteger(parsedWinnerId)) ||
      parsedScore1 < 0 ||
      parsedScore2 < 0
    ) {
      setError(t("brackets.resultInvalid"));
      return;
    }
    try {
      setError("");
      await onCorrect(selected, parsedScore1, parsedScore2, parsedWinnerId, techniques);
      setSelected(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("brackets.resultError"));
    }
  };

  return (
    <div className="admin-card bracket-results">
      <div className="admin-card__heading">
        <h2>{t("brackets.results")}</h2>
        <p>{t("brackets.resultsHint")}</p>
      </div>

      {finishedMatches.length ? (
        <div className="bracket-results__list">
          {finishedMatches.map((bracketMatch) => (
            <div className="bracket-results__row" key={bracketMatch.external_id}>
              <div className="bracket-results__meta">
                <strong>
                  {bracketMatch.match.stage === "repechage" ? t("brackets.repechage") : t("brackets.mainBracket")}
                  {` · ${t("brackets.roundPosition", { round: bracketMatch.round_number, position: bracketMatch.position })}`}
                </strong>
                <span>
                  {athleteName(bracketMatch.match.athlete1)} — {athleteName(bracketMatch.match.athlete2)}
                </span>
              </div>
              <div className="bracket-results__result">
                <strong>{bracketMatch.match.score_athlete1 ?? 0}:{bracketMatch.match.score_athlete2 ?? 0}</strong>
                <Button variant="outline" size="sm" onClick={() => openEditor(bracketMatch)}>
                  {t("brackets.editResult")}
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bracket-results__empty">{t("brackets.noFinishedMatches")}</div>
      )}

      <Dialog open={selected !== null} onOpenChange={(open) => !open && closeEditor()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("brackets.editResult")}</DialogTitle>
            <DialogDescription>{t("brackets.editResultHint")}</DialogDescription>
          </DialogHeader>

          {selected ? (
            <div className="result-editor">
              <div className="result-editor__scores">
                {([
                  [selected.match.athlete1, score1, setScore1, tech1, setTech1, parsedTech1],
                  [selected.match.athlete2, score2, setScore2, tech2, setTech2, parsedTech2],
                ] as const).map(([athlete, score, setScore, inputs, setInputs, parsed], index) => (
                  <div className="result-editor__side" key={index}>
                    <label>
                      <span>{athleteName(athlete)}</span>
                      <input
                        className="admin-input"
                        type="number"
                        min="0"
                        disabled={usesTechniques}
                        value={usesTechniques ? (parsed ? techniquePoints(parsed) : "") : score}
                        onChange={(event) => setScore(event.target.value)}
                      />
                    </label>
                    <div className="result-editor__techniques">
                      {TECHNIQUE_KEYS.map((key) => (
                        <label key={key}>
                          <span>{t(`match.technique.${key}`)}</span>
                          <input
                            className="admin-input"
                            type="number"
                            min="0"
                            placeholder="—"
                            value={inputs[key]}
                            onChange={(event) => setInputs({ ...inputs, [key]: event.target.value })}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="result-editor__hint">{t("brackets.techniquesHint")}</p>
              <div className="admin-field">
                <span>{t("match.winner")}</span>
                <Select value={winnerId} onValueChange={setWinnerId}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("match.selectWinner")} />
                  </SelectTrigger>
                  <SelectContent>
                    {selected.match.athlete1 ? (
                      <SelectItem value={String(selected.match.athlete1.id)}>
                        {athleteName(selected.match.athlete1)}
                      </SelectItem>
                    ) : null}
                    {selected.match.athlete2 ? (
                      <SelectItem value={String(selected.match.athlete2.id)}>
                        {athleteName(selected.match.athlete2)}
                      </SelectItem>
                    ) : null}
                    {allowDraw ? <SelectItem value={DRAW}>{t("match.draw")}</SelectItem> : null}
                  </SelectContent>
                </Select>
              </div>
              {error ? <div className="result-editor__error">{error}</div> : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={closeEditor} disabled={loading}>{t("common.cancel")}</Button>
            <Button onClick={save} disabled={loading || !winnerId}>
              {loading ? t("common.loading") : t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
