"use client";

import { NO_TECHNIQUES, TECHNIQUE_BY_POINTS } from "@/lib/techniques";
import { useCallback, useEffect, useRef, useState } from "react";
import { TIMER_STATUS, useTatamiStore } from "@/store/tatami";

import { Button } from "@/components/ui/button";
import { useRouteParams } from "@/lib/router";
import { TimerDisplay } from "./components/TimerDisplay";
import { MatchControls } from "./components/MatchControls";
import { FighterControls } from "./components/FighterControls";
import { TimeAdjustment } from "./components/TimeAdjustment";
import { FinishMatchDialog } from "./components/FinishMatchDialog";
//import { StartMatchDialog } from "./components/StartMatchDialog";
import { finishMatch as finishMatchApi, getMatch, startMatch as startMatchApi, updateScores } from "@/lib/api";
import { TimeSetting } from "./components/TimeSetting";
import { createEmptyMatch } from "@/lib/emptyMatch";
import { readDefaultMatchDuration } from "@/lib/tatami-settings";
import { useI18n } from "@/lib/i18n";
import { MATCH_STATUS } from "@/lib/interfaces";

export default function ManageTatami() {
  const { id: tatamiId, match_id } = useRouteParams();
  const { t } = useI18n();
  const {
    timerStatus,
    startTimestamp,
    pausedElapsed,
    durationMs,
    score1,
    score2,
    tech1,
    tech2,
    shido1,
    shido2,
    senshu,
    swap_status,
    currentMatch,
    setState,
    reset,
    setMatch,
  } = useTatamiStore();

  const [isHydrated, setIsHydrated] = useState(false);
  const [timeAdjustInput, setTimeAdjustInput] = useState({ minutes: 0, seconds: 0, milliseconds: 0 });
  const [showTimeAdjustDialog, setShowTimeAdjustDialog] = useState(false);
  const [timeSettingInput, setTimeSettingInput] = useState({ minutes: 1, seconds: 0 });
  const [showTimeSettingDialog, setShowTimeSettingDialog] = useState(false);
  const [localElapsed, setLocalElapsed] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  const loadMatchData = useCallback(
    async (matchId: string) => {
      try {
        const match = await getMatch(matchId);
        setMatch(match, readDefaultMatchDuration(tatamiId));
      } catch (error) {
        console.error("Error loading match data:", error);
      }
    },
    [setMatch, tatamiId],
  );

  useEffect(() => {
    if (!isHydrated) return;

    if (match_id === "empty") {
      setMatch(createEmptyMatch(), readDefaultMatchDuration(tatamiId));
    } else {
      loadMatchData(match_id as string);
    }
  }, [match_id, isHydrated, loadMatchData, setMatch]);

  const finishMatch = async (winnerId: number | null) => {
    if (!currentMatch) {
      alert(t("tatami.selectMatchFirst"));
      return;
    }

    try {
      if (match_id !== "empty") {
        await finishMatchApi(match_id as string, score1, score2, winnerId, [tech1, tech2]);
      }
      reset();
    } catch (error) {
      console.error("Error finishing match:", error);
      alert(t("match.finishError"));
    }
  };

  const pause = useCallback(() => {
    if (startTimestamp) {
      const total = pausedElapsed + (Date.now() - startTimestamp);
      setState({ timerStatus: TIMER_STATUS.PAUSED, startTimestamp: null, pausedElapsed: total });
    }
  }, [startTimestamp, pausedElapsed, setState]);

  const beginRun = useCallback(() => {
    const now = Date.now();
    setState({ timerStatus: TIMER_STATUS.RUNNING, startTimestamp: now });
  }, [setState]);

  const resume = useCallback(() => {
    beginRun();
  }, [beginRun]);

  const start = useCallback(async () => {
    if (!currentMatch) {
      alert(t("tatami.selectMatchFirst"));
      return;
    }

    if (currentMatch.status === MATCH_STATUS.STARTED) {
      beginRun();
      return;
    }

    try {
      if (match_id !== "empty") {
        await startMatchApi(match_id as string);
      }

      setState({ currentMatch: { ...currentMatch, status: MATCH_STATUS.STARTED } });
    } catch (error) {
      console.error("Error starting match:", error);
      alert(t("match.startError"));
      return;
    }

    beginRun();
  }, [currentMatch, match_id, setState, beginRun]);

  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (timerStatus === TIMER_STATUS.IDLE) {
          await start();
        } else if (timerStatus === TIMER_STATUS.PAUSED) {
          resume();
        } else {
          pause();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [timerStatus, resume, pause, start]);

  const adjustScore = async (fighter: 1 | 2, delta: number) => {
    if (!currentMatch) {
      alert(t("tatami.selectMatchFirst"));
      return;
    }

    // +1/+2/+3 add a yuko / waza-ari / ippon; -1/-2/-3 take one back (only if there is one).
    const key = TECHNIQUE_BY_POINTS[Math.abs(delta) as 1 | 2 | 3];
    const techniques = (fighter === 1 ? tech1 : tech2) ?? NO_TECHNIQUES;
    if (!key || (delta < 0 && techniques[key] === 0)) return;
    const current = fighter === 1 ? score1 : score2;
    const newTechniques = { ...techniques, [key]: techniques[key] + Math.sign(delta) };
    const newScore = Math.max(0, current + delta);

    try {
      if (match_id !== "empty") {
        await updateScores(match_id as string, fighter === 1 ? newScore : score1, fighter === 2 ? newScore : score2);
      }
      setState({ [`score${fighter}`]: newScore, [`tech${fighter}`]: newTechniques });
    } catch (error) {
      console.error("Error updating score:", error);
      alert(t("match.scoreError"));
    }
  };

  const setShido = (fighter: 1 | 2, value: number) => {
    const newShido = Math.max(0, Math.min(5, value));
    setState({ [`shido${fighter}`]: newShido });
  };

  const setSenshu = (fighter_or_zero: 0 | 1 | 2) => {
    setState({ senshu: fighter_or_zero });
  };

  const formatRemainingForInput = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const milliseconds = Math.floor((ms % 1000) / 10);
    return { minutes, seconds, milliseconds };
  };

  const saveTimeAdjustment = () => {
    if (
      timeAdjustInput.minutes < 0 ||
      timeAdjustInput.seconds < 0 ||
      timeAdjustInput.seconds > 59 ||
      timeAdjustInput.milliseconds < 0 ||
      timeAdjustInput.milliseconds > 99
    ) {
      alert(t("match.invalidTime"));
      return;
    }
    adjustRemainingTime(timeAdjustInput.minutes, timeAdjustInput.seconds, timeAdjustInput.milliseconds);
    setShowTimeAdjustDialog(false);
  };

  const saveTimeSetting = () => {
    if (timeSettingInput.minutes < 0 || timeSettingInput.seconds < 0 || timeSettingInput.seconds > 59) {
      alert(t("match.invalidTime"));
      return;
    }
    setDurationTime(timeSettingInput.minutes, timeSettingInput.seconds);
    setShowTimeSettingDialog(false);
  };

  const setDurationTime = (minutes: number, seconds: number) => {
    const newDuration = (minutes * 60 + seconds) * 1000;
    setState({ durationMs: newDuration });
  };

  const adjustRemainingTime = (minutes: number, seconds: number, milliseconds: number) => {
    const newRemaining = (minutes * 60 + seconds) * 1000 + milliseconds * 10;
    const newElapsed = Math.max(0, durationMs - newRemaining);
    setState({ pausedElapsed: newElapsed });
  };

  const remaining = Math.max(0, durationMs - localElapsed);
  const currentRemaining = formatRemainingForInput(remaining);

  useEffect(() => {
    if (timerStatus === TIMER_STATUS.RUNNING && startTimestamp) {
      intervalRef.current = setInterval(() => {
        const now = Date.now();
        const elapsed = pausedElapsed + (now - startTimestamp);
        setLocalElapsed(elapsed);

        if (elapsed >= durationMs) {
          pause();
        }
      }, 100);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setLocalElapsed(pausedElapsed);
    }

    if (timerStatus === TIMER_STATUS.PAUSED) {
      setTimeAdjustInput({
        minutes: currentRemaining.minutes,
        seconds: currentRemaining.seconds,
        milliseconds: currentRemaining.milliseconds,
      });
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [
    timerStatus,
    startTimestamp,
    pausedElapsed,
    currentRemaining.minutes,
    currentRemaining.seconds,
    currentRemaining.milliseconds,
    durationMs,
    pause,
  ]);

  const handleTimeAdjustInputChange = (field: "minutes" | "seconds" | "milliseconds", value: number) => {
    setTimeAdjustInput((prev) => ({ ...prev, [field]: value }));
  };

  const handleTimeSettingInputChange = (field: "minutes" | "seconds", value: number) => {
    setTimeSettingInput((prev) => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    setTimeSettingInput({
      minutes: Math.floor(durationMs / 60_000),
      seconds: Math.floor((durationMs % 60_000) / 1000),
    });
  }, [durationMs]);

  const swap = useCallback(() => {
    setState({ swap_status: !swap_status });
  }, [setState, swap_status]);

  if (!isHydrated) {
    return (
      <main className="match-admin"><p className="match-admin__loading">{t("common.loading")}</p></main>
    );
  }

  return (
    <main className="match-admin">
      <header className="match-admin__header">
        <div>
          <p className="match-admin__eyebrow">{t("common.tatami", { id: tatamiId })}</p>
          <h1>{t("match.control")}</h1>
        </div>
        <div className="match-admin__header-actions">
          <Button variant="outline" onClick={swap}>
            {t("match.swap")}
          </Button>
          <Button variant="outline" onClick={() => (window.location.href = `/admin/tatami/${tatamiId}`)}>
            {t("match.setupNew")}
          </Button>
        </div>
      </header>

      {/* Match Status */}
      <div className="match-status">
        <span
          className={`match-status__badge ${
            currentMatch?.status === MATCH_STATUS.NOT_STARTED
              ? "is-pending"
              : currentMatch?.status === MATCH_STATUS.STARTED
                ? "is-running"
                : "is-finished"
          }`}
        >
          {currentMatch?.status === MATCH_STATUS.NOT_STARTED
            ? t("match.notStarted")
            : currentMatch?.status === MATCH_STATUS.STARTED
              ? t("match.started")
              : t("match.finished")}
        </span>
      </div>
      {currentMatch && currentMatch.status !== MATCH_STATUS.FINISHED ? (
        <>
          <TimerDisplay remaining={remaining} durationMs={durationMs} />

          <MatchControls timerStatus={timerStatus} onStart={start} onPause={pause} onResume={resume} />

          <FighterControls
            currentMatch={currentMatch}
            score1={score1}
            score2={score2}
            tech1={tech1}
            tech2={tech2}
            shido1={shido1}
            shido2={shido2}
            senshu={senshu}
            swap_status={swap_status}
            onAdjustScore={adjustScore}
            onSetShido={setShido}
            onSetSenshu={setSenshu}
          />

          <div className="match-secondary-actions">
            <TimeSetting
              timeSettingInput={timeSettingInput}
              showTimeSettingDialog={showTimeSettingDialog}
              onTimeSettingInputChange={handleTimeSettingInputChange}
              onShowTimeSettingDialogChange={setShowTimeSettingDialog}
              onSaveTimeSetting={saveTimeSetting}
            />

            <TimeAdjustment
              timerStatus={timerStatus}
              timeAdjustInput={timeAdjustInput}
              showTimeAdjustDialog={showTimeAdjustDialog}
              onTimeAdjustInputChange={handleTimeAdjustInputChange}
              onShowTimeAdjustDialogChange={setShowTimeAdjustDialog}
              onSaveTimeAdjustment={saveTimeAdjustment}
            />

            {currentMatch.status === MATCH_STATUS.STARTED && (
              match_id === "empty" ? (
                <div className="border rounded-lg p-4 border-red-500 bg-red-50">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-red-800">{t("match.finish")}</h3>
                    <Button variant="destructive" size="sm" onClick={() => finishMatch(0)}>
                      {t("match.finish")}
                    </Button>
                  </div>
                </div>
              ) : (
                <FinishMatchDialog
                  currentMatch={currentMatch}
                  score1={score1}
                  score2={score2}
                  swap_status={swap_status}
                  senshu={senshu}
                  onFinishMatch={finishMatch}
                />
              )
            )}
          </div>
        </>
      ) : (
        <div className="admin-notice">
          <div className="text-gray-600">
            {t("match.noSelection")}{" "}
            <a href={`/admin/tatami/${tatamiId}`} className="text-blue-600 underline">
              {t("match.setup")}
            </a>{" "}
          </div>
        </div>
      )}
    </main>
  );
}
