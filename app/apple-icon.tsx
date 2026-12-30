import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0E0E10",
        }}
      >
        <div
          style={{
            width: 148,
            height: 148,
            borderRadius: 36,
            background: "linear-gradient(135deg, #818CF8 0%, #03C75A 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              background: "#0E0E10",
            }}
          />
        </div>
      </div>
    ),
    { ...size }
  );
}
