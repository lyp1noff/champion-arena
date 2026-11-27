"use client";

import { useCallback } from "react";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { logout } from "@/lib/api/auth";

export function useLogout() {
  const t = useTranslations("Shell");
  const router = useRouter();

  return useCallback(async () => {
    try {
      await logout();
      router.push("/");
      router.refresh();
    } catch {
      toast.error(t("logoutError"));
    }
  }, [router, t]);
}
