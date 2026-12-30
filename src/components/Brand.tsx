/**
 * The one Trackflix brand lockup, shared by the app header, the sign-in
 * page and the admin page so logo/font can never diverge:
 * transparent Space icon (no tile), Avenir Next Condensed wordmark
 * (TRACK in text color, FLIX in accent), system-font tagline.
 */
export default function Brand({
  tagline = "THE BEST SERIES, CHECKED OFF",
  suffix,
  large = false,
}: {
  tagline?: string;
  /** e.g. "ADMIN" — rendered in the app system font, not the wordmark font */
  suffix?: string;
  large?: boolean;
}) {
  return (
    <div className={`brand${large ? " brand-large" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo-img" src="/trackflix-icon.png?v=space2" alt="" aria-hidden />
      <span className="brand-text">
        <h1 className="logo">
          TRACK<span className="flix">FLIX</span>
          {suffix ? <span className="brand-suffix"> {suffix}</span> : null}
        </h1>
        <span className="tagline">{tagline}</span>
      </span>
    </div>
  );
}
