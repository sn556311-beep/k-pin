import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#0E0E10",
        surface: "#18191C",
        prompt: "#1E1F23",
        ink: {
          DEFAULT: "#F3F4F6",
          secondary: "#9CA3AF",
          muted: "#6B7280",
        },
        naver: {
          DEFAULT: "#03C75A",
          hover: "#02B350",
        },
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgba(0, 0, 0, 0.35)",
        prompt:
          "0 0 0 1px rgba(129, 140, 248, 0.28), 0 10px 32px -6px rgba(0, 0, 0, 0.5)",
      },
    },
  },
  plugins: [],
};

export default config;
