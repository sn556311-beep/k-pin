import { ImageResponse } from "next/og";
import { OG_IMAGE_ALT } from "@/lib/site";

export const alt = OG_IMAGE_ALT;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 76px",
          background:
            "linear-gradient(135deg, #0E0E10 0%, #18191C 58%, #0F1A18 100%)",
          color: "#F3F4F6",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top brand row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: 20,
                background:
                  "linear-gradient(135deg, #818CF8 0%, #03C75A 100%)",
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "center",
                paddingTop: 16,
              }}
            >
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  background: "#0E0E10",
                }}
              />
            </div>
            <div
              style={{
                fontSize: 46,
                fontWeight: 700,
                letterSpacing: -1.5,
                color: "#F3F4F6",
              }}
            >
              K-Pin
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 24px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.12)",
              backgroundColor: "#18191C",
              color: "#9CA3AF",
              fontSize: 24,
            }}
          >
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: "#03C75A",
              }}
            />
            No account required
          </div>
        </div>

        {/* Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 78,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: -2.5,
            }}
          >
            <span style={{ color: "#F3F4F6" }}>Korean places.</span>
            <span style={{ display: "flex" }}>
              <span style={{ color: "#03C75A" }}>One tap</span>
              <span style={{ color: "#F3F4F6" }}>&nbsp;to Naver Map.</span>
            </span>
          </div>
          <div
            style={{
              fontSize: 28,
              lineHeight: 1.4,
              color: "#9CA3AF",
              maxWidth: 920,
            }}
          >
            Search Korean spots with English typos or paste a Google Maps link
            and jump straight into Naver Map.
          </div>
        </div>

        {/* Bottom chips */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 22,
          }}
        >
          <div style={{ display: "flex", gap: 14 }}>
            <div
              style={{
                display: "flex",
                padding: "11px 22px",
                borderRadius: 999,
                backgroundColor: "#1E1F23",
                border: "1px solid rgba(255,255,255,0.10)",
                color: "#D1D5DB",
              }}
            >
              Typo-tolerant search
            </div>
            <div
              style={{
                display: "flex",
                padding: "11px 22px",
                borderRadius: 999,
                backgroundColor: "#1E1F23",
                border: "1px solid rgba(255,255,255,0.10)",
                color: "#D1D5DB",
              }}
            >
              Google Maps link converter
            </div>
          </div>
          <div style={{ color: "#6B7280", fontSize: 22 }}>
            k-pin-theta.vercel.app
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
