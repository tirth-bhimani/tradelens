import { getCurrentProfile } from "@/lib/auth/actions";
import { Navbar } from "@/components/landing/Navbar";
import { MarketTicker } from "@/components/landing/MarketTicker";
import { HeroSection } from "@/components/landing/HeroSection";
import { LeakShowcase } from "@/components/landing/LeakShowcase";
import { RuleLabShowcase } from "@/components/landing/RuleLabShowcase";
import { ChargesEngine } from "@/components/landing/ChargesEngine";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";

export default async function HomePage() {
  const { user } = await getCurrentProfile();
  return (
    <div className="min-h-screen flex flex-col bg-background text-slate-900 dark:text-slate-100 transition-colors duration-200">
      <Navbar signedIn={!!user} />
      <main className="flex-1">
        <HeroSection />
        <LeakShowcase />
        <RuleLabShowcase />
        <ChargesEngine />
        <CtaSection />
      </main>
      <Footer />
    </div>
  );
}
