"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { getCurrentUser, logout } from "@/lib/api/auth";
import { CurrentUser } from "@/lib/interfaces";

// Placeholder landing page for coach accounts; the coach cabinet comes in phase 2.
export default function CoachPage() {
  const t = useTranslations("Coach");
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    getCurrentUser().then((current) => {
      if (!current) {
        router.replace("/login");
        return;
      }
      setUser(current);
    });
  }, [router]);

  const handleLogout = async () => {
    try {
      await logout();
      router.push("/");
      router.refresh();
    } catch {
      toast.error(t("logoutError"));
    }
  };

  if (!user) return null;

  return (
    <main className="container mx-auto py-10">
      <h1 className="mb-2 text-3xl font-bold">{t("title", { username: user.username })}</h1>
      <p className="mb-6 text-muted-foreground">{t("comingSoon")}</p>
      <Button variant="outline" onClick={handleLogout}>
        {t("logout")}
      </Button>
    </main>
  );
}
