import { auth, signIn, signOut } from "@/auth";
import { getStateForUser } from "@/lib/state";
import TrackflixApp from "@/components/TrackflixApp";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <main className="shell">
        <header className="header" style={{ justifyContent: "center" }}>
          <div className="brand">
            <span className="logo-tile">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/trackflix-icon.png" alt="" aria-hidden />
            </span>
            <span className="brand-text">
              <h1 className="logo">
                TRACK<span className="flix">FLIX</span>
              </h1>
              <span className="tagline">THE BEST SERIES, CHECKED OFF</span>
            </span>
          </div>
        </header>
        <section className="signin">
          <p>Your own watched list, season progress, and reviews.</p>
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/" });
            }}
          >
            <button className="google-btn" type="submit">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
              </svg>
              Sign in with Google
            </button>
          </form>
          <p style={{ fontSize: 13 }}>New here? You start in To Watch.</p>
        </section>
      </main>
    );
  }

  const initialState = await getStateForUser(session.user.id);

  return (
    <TrackflixApp
      initialState={initialState}
      signOutAction={async () => {
        "use server";
        await signOut({ redirectTo: "/" });
      }}
    />
  );
}
