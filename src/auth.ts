import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { prisma } from "@/lib/db";

/**
 * Auth.js (NextAuth v5) with Google as the only provider.
 * Users are keyed by their Google subject (`sub` claim) in the `users`
 * table; the database user id is carried in the JWT/session and is the
 * ONLY user identity the API routes trust — never a client-supplied id.
 * trustHost is required behind Render's proxy.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],
  callbacks: {
    async jwt({ token, profile }) {
      if (profile?.sub && profile.email) {
        const user = await prisma.user.upsert({
          where: { googleSubject: profile.sub },
          update: {
            email: profile.email,
            name: profile.name ?? null,
            image: profile.picture ?? null,
          },
          create: {
            googleSubject: profile.sub,
            email: profile.email,
            name: profile.name ?? null,
            image: profile.picture ?? null,
          },
        });
        token.userId = user.id;
        token.email = user.email;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof token.userId === "string") {
        session.user.id = token.userId;
      }
      return session;
    },
  },
});

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email?: string | null;
      name?: string | null;
      image?: string | null;
    };
  }
}
