import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Hind_Siliguri, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bengali",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700", "800"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Blundersliga",
  description:
    "Official Blundersliga Tournament Tracker — Live Points Table, Fixtures, Squads Datasheet, Timed Bidding Room, and AI Match Screenshot Extraction.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${hindSiliguri.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen flex flex-col bg-[#060b14] text-slate-100 antialiased selection:bg-emerald-500 selection:text-slate-950 relative">
        {/* Subtle Broadcast Ambient Glows */}
        <div className="fixed top-[-12%] left-[-10%] w-[480px] h-[480px] bg-emerald-500/20 ambient-glow-circle z-0" />
        <div className="fixed top-[25%] right-[-12%] w-[520px] h-[520px] bg-amber-500/15 ambient-glow-circle z-0" />
        <div className="fixed bottom-[-12%] left-[25%] w-[540px] h-[540px] bg-teal-500/15 ambient-glow-circle z-0" />

        {/* Atmospheric Low-Opacity Pitch/Founder Backdrop for Maximum Data Contrast */}
        <div
          className="fixed inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat opacity-[0.14]"
          style={{ backgroundImage: "url('/blundersliga-founder.jpg')" }}
        />
        <div className="fixed inset-0 pointer-events-none z-0 bg-gradient-to-b from-[#060b14]/75 via-[#060b14]/88 to-[#050911]/95" />

        <div className="relative z-10 flex min-h-screen flex-col">
          <Navbar />
          <main className="flex-1 mx-auto w-full max-w-6xl px-3 sm:px-6 py-4 sm:py-7 pb-24 md:pb-10">
            {children}
          </main>
          <footer className="border-t border-slate-800/80 bg-[#050911]/90 backdrop-blur-md py-5 text-center text-xs text-slate-400">
            <div className="mx-auto max-w-6xl px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
              <span className="font-semibold text-slate-300">
                Blundersliga &bull; Win = 3 pts &bull; Draw = 1 pt &bull; Loss = 0 pts
              </span>
              <span>
                Sorted by: Points &rarr; Goal Difference (GF &minus; GA) &rarr; Goals Scored (GF)
              </span>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
