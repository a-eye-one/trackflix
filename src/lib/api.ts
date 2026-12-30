import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getStateForUser } from "@/lib/state";

/** Returns the signed-in database user id, or a 401 response. */
export async function requireUserId(): Promise<
  { userId: string } | { response: NextResponse }
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return {
      response: NextResponse.json({ error: "Not signed in" }, { status: 401 }),
    };
  }
  return { userId };
}

export async function stateResponse(userId: string) {
  return NextResponse.json(await getStateForUser(userId));
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}
