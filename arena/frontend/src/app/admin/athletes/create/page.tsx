"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import AthleteForm from "@/components/athlete-form";
import { Page, PageHeader } from "@/components/shell/page";
import { Card, CardContent } from "@/components/ui/card";

export default function CreateAthletePage() {
  const t = useTranslations("AdminAthletes");
  const router = useRouter();

  async function handleCreate() {
    router.push("/admin/athletes");
  }

  return (
    <Page className="max-w-2xl">
      <PageHeader
        breadcrumbs={[{ label: t("title"), href: "/admin/athletes" }, { label: t("createTitle") }]}
        title={t("createTitle")}
      />
      <Card>
        <CardContent className="pt-6">
          <AthleteForm onSuccess={handleCreate} />
        </CardContent>
      </Card>
    </Page>
  );
}
