import { BACKEND_URL } from "@/lib/config";
import { Application, ApplicationResponse, ApplicationReviewAction, Tournament } from "@/lib/interfaces";

import { fetchWithRefresh } from "./api";

export async function getApplications(tournamentId: number) {
  const res = await fetchWithRefresh(`${BACKEND_URL}/tournaments/${tournamentId}/applications`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load applications");
  return res.json();
}

export async function createApplication(data: Application): Promise<ApplicationResponse> {
  const res = await fetchWithRefresh(`${BACKEND_URL}/tournaments/${data.tournament_id}/applications`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

  if (!res.ok) {
    const msg = (await res.json())?.detail || "Failed to submit";
    throw new Error(msg);
  }

  return res.json();
}

export async function approveAllApplications(tournamentId: number, categoryId?: number) {
  const res = await fetchWithRefresh(`${BACKEND_URL}/tournaments/${tournamentId}/applications/approve-all`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tournament_id: tournamentId, ...(categoryId ? { category_id: categoryId } : {}) }),
  });
  if (!res.ok) {
    const msg = (await res.json())?.detail || "Failed to approve applications";
    throw new Error(msg);
  }
  return res.json();
}

async function postOrThrow(url: string, body?: unknown) {
  const res = await fetchWithRefresh(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  return res.json();
}

export function approveApplication(tournamentId: number, applicationId: number) {
  return postOrThrow(`${BACKEND_URL}/tournaments/${tournamentId}/applications/${applicationId}/approve`);
}

export function reviewApplication(
  tournamentId: number,
  applicationId: number,
  action: ApplicationReviewAction,
  comment?: string,
) {
  return postOrThrow(`${BACKEND_URL}/tournaments/${tournamentId}/applications/${applicationId}/review`, {
    action,
    comment: comment?.trim() || null,
  });
}

export async function clearBootstrapLock(tournamentId: number): Promise<Tournament> {
  const res = await fetchWithRefresh(`${BACKEND_URL}/tournaments/${tournamentId}/bootstrap-lock`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to reopen registration");
  return res.json();
}
