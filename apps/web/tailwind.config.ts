import type { Config } from "tailwindcss";

// Shared scales keep utility states (including opacity and dark variants) consistent.
const orange = {
  50: "#fff5ed", 100: "#ffe7d2", 200: "#ffd0a6", 300: "#ffb273",
  400: "#ff9646", 500: "#f97316", 600: "#df5706", 700: "#ac4003",
  800: "#893607", 900: "#693213", 950: "#3c2114",
};

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "!./app/api/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      borderRadius: {
        panel: "var(--radius-panel)", control: "var(--radius-control)", small: "var(--radius-small)",
      },
      boxShadow: { panel: "var(--shadow-panel)", elevated: "var(--shadow-elevated)" },
      fontSize: {
        caption: ["0.75rem", { lineHeight: "1.5" }],
        ui: ["0.875rem", { lineHeight: "1.5" }],
        copy: ["0.975rem", { lineHeight: "1.65" }],
      },
      fontFamily: {
        sans: ["var(--font-sans)", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
      },
      colors: {
        slate: {
          50: "#faf7f4", 100: "#f4efeb", 200: "#e7e1dd", 300: "#d1cbc7",
          400: "#939297", 500: "#6b6b75", 600: "#53535f", 700: "#393a46",
          800: "#282a35", 900: "#151722", 950: "#101118",
        },
        blue: orange, sky: orange, orange,
        action: "var(--button)",
        brand: "rgb(var(--brand-rgb) / <alpha-value>)",
        accent: "rgb(var(--accent-rgb) / <alpha-value>)",
        surface: "rgb(var(--surface-rgb) / <alpha-value>)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        profit: "#10b981",
        loss: "#ef4444",
      },
    },
  },
  plugins: [],
};

export default config;
