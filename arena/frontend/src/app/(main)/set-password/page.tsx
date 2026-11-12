"use client";

import { FormEvent, useEffect, useState } from "react";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { inspectPasswordToken, setPasswordWithToken } from "@/lib/api/auth";
import { PasswordTokenInfo } from "@/lib/interfaces";

const MIN_PASSWORD_LENGTH = 8;

/** The link token travels in the URL fragment so it never reaches server or proxy logs. */
function readTokenFromHash(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

export default function SetPasswordPage() {
  const t = useTranslations("SetPassword");
  const router = useRouter();
  const [token, setToken] = useState("");
  const [info, setInfo] = useState<PasswordTokenInfo | null>(null);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const value = readTokenFromHash();
    setToken(value);
    if (!value) {
      setChecking(false);
      return;
    }
    inspectPasswordToken(value)
      .then(setInfo)
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      toast.error(t("tooShort", { min: MIN_PASSWORD_LENGTH }));
      return;
    }
    if (password !== confirm) {
      toast.error(t("mismatch"));
      return;
    }
    try {
      setSaving(true);
      await setPasswordWithToken(token, password);
      toast.success(t("success"));
      router.push("/login");
    } catch {
      toast.error(t("error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex flex-1 items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">{info?.purpose === "reset" ? t("resetTitle") : t("inviteTitle")}</CardTitle>
            <CardDescription>
              {checking ? t("checking") : info ? t("description", { username: info.username }) : t("invalid")}
            </CardDescription>
          </CardHeader>
          {info && (
            <CardContent>
              <form onSubmit={handleSubmit} className="flex flex-col gap-6">
                <div className="grid gap-2">
                  <Label htmlFor="new-password">{t("password")}</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="confirm-password">{t("confirm")}</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={saving}>
                  {t("submit")}
                </Button>
              </form>
            </CardContent>
          )}
        </Card>
      </div>
    </main>
  );
}
