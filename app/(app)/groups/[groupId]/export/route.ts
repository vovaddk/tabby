import { db } from "@/db";
import { AppError } from "@/lib/server/errors";
import { exportExpensesCsv } from "@/lib/server/expenses";
import { getCurrentUser } from "@/lib/server/session";

export async function GET(_request: Request, ctx: RouteContext<"/groups/[groupId]/export">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in to export expenses", { status: 401 });
  const { groupId } = await ctx.params;
  try {
    const { csv, group } = await exportExpensesCsv(db, groupId, user.id);
    const slug = group.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="tabby-${slug}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") {
      return new Response("Group not found", { status: 404 });
    }
    throw error;
  }
}
