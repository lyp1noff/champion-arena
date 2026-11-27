import { AppShell } from "@/components/shell/app-shell";

import { verifyTokenFromCookie } from "@/lib/auth";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const payload = await verifyTokenFromCookie();
  return (
    <AppShell variant="admin" username={payload?.sub ?? ""}>
      {children}
    </AppShell>
  );
}
