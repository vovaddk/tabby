import { AppHeader } from "@/components/app-header";
import { requireUser } from "@/lib/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return (
    <>
      <AppHeader user={user} />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20 pt-8">
        {children}
      </main>
    </>
  );
}
