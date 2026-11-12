import { BACKEND_URL } from "@/lib/config";
import {
  ClubAthlete,
  CoachApplication,
  CoachAthlete,
  CoachAthleteInput,
  CoachCategory,
  CoachTournament,
} from "@/lib/interfaces";

import { fetchWithRefresh } from "./api";

/** Raised when the backend found athletes that look like the one being created. */
export class SimilarAthletesError extends Error {
  constructor(public candidates: ClubAthlete[]) {
    super("Similar athletes already exist");
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetchWithRefresh(`${BACKEND_URL}${path}`, {
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const detail = data?.detail;
    if (res.status === 409 && Array.isArray(detail?.candidates)) {
      throw new SimilarAthletesError(detail.candidates);
    }
    throw new Error(typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  return res.json();
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const coachApi = {
  myAthletes: () => request<CoachAthlete[]>("/coach/athletes"),
  searchAthletes: (q: string) => request<ClubAthlete[]>(`/coach/athletes/search?q=${encodeURIComponent(q)}`),
  createAthlete: (data: CoachAthleteInput, force = false) =>
    request<CoachAthlete>("/coach/athletes", { method: "POST", ...json({ ...data, force }) }),
  updateAthlete: (id: number, data: CoachAthleteInput) =>
    request<CoachAthlete>(`/coach/athletes/${id}`, { method: "PUT", ...json(data) }),
  claimAthlete: (id: number) => request<CoachAthlete>(`/coach/athletes/${id}/claim`, { method: "POST" }),
  tournaments: () => request<CoachTournament[]>("/coach/tournaments"),
  categories: () => request<CoachCategory[]>("/coach/categories"),
  applications: (tournamentId: number) =>
    request<CoachApplication[]>(`/coach/tournaments/${tournamentId}/applications`),
  submitApplication: (tournamentId: number, data: { athlete_id: number; category_id: number; comment?: string }) =>
    request<CoachApplication>(`/coach/tournaments/${tournamentId}/applications`, { method: "POST", ...json(data) }),
  updateApplication: (id: number, data: { category_id: number; comment?: string | null }) =>
    request<CoachApplication>(`/coach/applications/${id}`, { method: "PUT", ...json(data) }),
  withdrawApplication: (id: number) =>
    request<CoachApplication>(`/coach/applications/${id}/withdraw`, { method: "POST" }),
  resubmitApplication: (id: number) =>
    request<CoachApplication>(`/coach/applications/${id}/resubmit`, { method: "POST" }),
};
