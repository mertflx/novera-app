import type { Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { NotificationDone } from "@/components/notification-done";

export const viewport: Viewport = { viewportFit: "cover" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppShell>{children}</AppShell>
      <NotificationDone />
    </>
  );
}
