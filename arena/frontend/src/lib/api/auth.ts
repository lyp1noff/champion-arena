import { BACKEND_URL } from "@/lib/config";
import { CurrentUser, PasswordTokenInfo } from "@/lib/interfaces";

export async function login({ username, password }: { username: string; password: string }) {
  const res = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ username, password }),
  });

  if (!res.ok) {
    const data = await res.json();
    throw new Error(data?.detail || "Login failed");
  }

  return true;
}

export async function logout() {
  const res = await fetch(`${BACKEND_URL}/auth/logout`, {
    method: "POST",
    credentials: "include",
  });

  if (!res.ok) {
    throw new Error("Logout failed");
  }

  return true;
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const res = await fetch(`${BACKEND_URL}/auth/me`, { credentials: "include", cache: "no-store" });
  if (!res.ok) return null;
  return res.json();
}

/** Returns null when the invite/reset link is invalid, used or expired. */
export async function inspectPasswordToken(token: string): Promise<PasswordTokenInfo | null> {
  const res = await fetch(`${BACKEND_URL}/auth/password-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) return null;
  return res.json();
}

export async function setPasswordWithToken(token: string, password: string): Promise<void> {
  const res = await fetch(`${BACKEND_URL}/auth/set-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(typeof data?.detail === "string" ? data.detail : "Failed to set password");
  }
}
