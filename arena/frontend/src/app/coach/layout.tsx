import { AppShell } from "@/components/shell/app-shell";

import { verifyTokenFromCookie } from "@/lib/auth";

export default async function CoachLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const payload = await verifyTokenFromCookie();
  return (
    <AppShell variant="coach" username={payload?.sub ?? ""}>
      {children}
    </AppShell>
  );
}
