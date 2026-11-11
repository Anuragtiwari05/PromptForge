import { ImageResponse } from "next/og";
import { SITE_DESCRIPTION, SITE_NAME } from "@/config/site";

export const alt = `${SITE_NAME}: ${SITE_DESCRIPTION}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The social preview: black, one big wordmark, the PET track as three nodes. */
export default function OpenGraphImage() {
  const nodes = ["Persona", "Environment", "Task"];
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#000000",
        color: "#fafafa",
        padding: 72,
        border: "2px solid #262626",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
        {nodes.map((name, index) => (
          <div
            key={name}
            style={{ display: "flex", alignItems: "center", gap: 0 }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 20,
                  background: "#fafafa",
                }}
              />
              <div style={{ fontSize: 28, color: "#a3a3a3" }}>{name}</div>
            </div>
            {index < nodes.length - 1 && (
              <div
                style={{
                  width: 72,
                  height: 2,
                  background: "#404040",
                  margin: "0 24px",
                }}
              />
            )}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div
          style={{
            fontSize: 152,
            fontWeight: 700,
            letterSpacing: "-0.055em",
            lineHeight: 0.95,
          }}
        >
          {SITE_NAME}
        </div>
        <div style={{ fontSize: 40, color: "#a3a3a3", maxWidth: 900 }}>
          {SITE_DESCRIPTION}
        </div>
      </div>
    </div>,
    size,
  );
}
