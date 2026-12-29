import { getCurrentProfile } from "@/lib/auth/actions";
import { headers } from "next/headers";
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { IdleSessionTimeout } from "@/components/auth/idle-session-timeout";

const jakarta = localFont({
  src: "./fonts/PlusJakartaSans.ttf",
  weight: "200 800",
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "TradeLens | Behavioral Trade Journal & Rule Backtester",
  description: "Identify trading behavior leaks and replay rules on your past trades.",
  icons: {
    icon: [
      { url: "/brand/icon-square-light.png", media: "(prefers-color-scheme: light)" },
      { url: "/brand/icon-square-dark.png", media: "(prefers-color-scheme: dark)" },
      { url: "/favicon.ico" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { user } = await getCurrentProfile();
  const nonce = (await headers()).get("x-nonce") || undefined;
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${jakarta.variable} ${jakarta.className} scroll-smooth`} suppressHydrationWarning>
      <head>
        {/* Anti-FOUC inline script in <head> to immediately apply theme before DOM paint without mutating <body> */}
        <script nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(function() {
              try {
                var theme = localStorage.getItem('theme');
                var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                if (theme === 'dark' || (!theme && prefersDark)) {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (e) {}
            })()`,
          }}
        />
      </head>
      <body
        className="min-h-screen antialiased bg-background text-foreground transition-colors duration-200 font-sans"
        suppressHydrationWarning
      >
        <ThemeProvider>
          {children}
          {/* Automatic inactivity timeout active across the entire application */}
          {user && <IdleSessionTimeout />}
        </ThemeProvider>
      </body>
    </html>
  );
}
