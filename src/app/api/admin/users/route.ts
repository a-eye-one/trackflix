import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/state";

export const dynamic = "force-dynamic";

/** Admin-only user list. Signed-in ADMIN_EMAILS session required — the
 *  catalog token alone is NOT enough (user PII stays session-gated). */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Admins only" }, { status: 403 });
  }
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true, email: true, name: true, image: true,
      createdAt: true, updatedAt: true,
      _count: { select: { userSeries: true, reviews: true } },
    },
  });
  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id, email: u.email, name: u.name, image: u.image,
      createdAt: u.createdAt, updatedAt: u.updatedAt,
      marks: u._count.userSeries, reviews: u._count.reviews,
      isAdmin: isAdminEmail(u.email),
    })),
  });
}
