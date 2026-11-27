"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { Page, PageHeader } from "@/components/shell/page";
import { TournamentForm } from "@/components/tournament-form";
import { Card, CardContent } from "@/components/ui/card";

export default function CreateTournamentPage() {
  const t = useTranslations("AdminTournaments");
  const router = useRouter();

  return (
    <Page className="max-w-2xl">
      <PageHeader
        breadcrumbs={[{ label: t("title"), href: "/admin/tournaments" }, { label: t("createTitle") }]}
        title={t("createTitle")}
      />
      <Card>
        <CardContent className="pt-6">
          <TournamentForm
            onSuccess={() => {
              router.push("/admin/tournaments");
            }}
          />
        </CardContent>
      </Card>
    </Page>
  );
}
