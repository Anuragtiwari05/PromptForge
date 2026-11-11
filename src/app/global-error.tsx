"use client";

/**
 * The last safety net: used only if the root layout itself fails. It cannot
 * use the app's styles or components, so it carries a few of its own, in the
 * same black and white.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#000",
          color: "#fafafa",
          fontFamily: "system-ui, sans-serif",
          padding: 24,
        }}
      >
        <div role="alert" style={{ maxWidth: 440 }}>
          <h1 style={{ fontSize: 32, margin: "0 0 12px" }}>
            Something went wrong
          </h1>
          <p style={{ color: "#a3a3a3", margin: "0 0 20px", lineHeight: 1.5 }}>
            PromptForge could not start. Try again in a moment.
          </p>
          <button
            type="button"
            onClick={() => window.history.back()}
            style={{
              background: "transparent",
              color: "#fafafa",
              border: "1px solid #404040",
              borderRadius: 6,
              padding: "10px 18px",
              fontSize: 16,
              cursor: "pointer",
              marginRight: 12,
            }}
          >
            ← Back
          </button>
          <button
            type="button"
            onClick={reset}
            style={{
              background: "#fafafa",
              color: "#000",
              border: 0,
              borderRadius: 6,
              padding: "10px 18px",
              fontSize: 16,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
