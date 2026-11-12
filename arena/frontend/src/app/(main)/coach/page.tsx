"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { getCurrentUser, logout } from "@/lib/api/auth";
import { CurrentUser } from "@/lib/interfaces";

import { AthletesPanel } from "./components/athletes-panel";
import { TournamentsPanel } from "./components/tournaments-panel";

export default function CoachPage() {
  const t = useTranslations("Coach");
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    getCurrentUser().then((current) => {
      if (!current || current.role !== "coach") {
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
    <main className="container mx-auto max-w-5xl py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">{t("title", { username: user.username })}</h1>
        <Button variant="outline" onClick={handleLogout}>
          {t("logout")}
        </Button>
      </div>
      <Tabs defaultValue="tournaments">
        <TabsList className="mb-4">
          <TabsTrigger value="tournaments">{t("tabs.tournaments")}</TabsTrigger>
          <TabsTrigger value="athletes">{t("tabs.athletes")}</TabsTrigger>
        </TabsList>
        <TabsContent value="tournaments">
          <TournamentsPanel />
        </TabsContent>
        <TabsContent value="athletes">
          <AthletesPanel />
        </TabsContent>
      </Tabs>
    </main>
  );
}
