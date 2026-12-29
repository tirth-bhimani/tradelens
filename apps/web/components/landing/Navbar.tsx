"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { Menu, X, LogOut, LayoutDashboard } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { STORAGE_KEY_LAST_ACTIVITY } from "@/lib/auth/idle-timer";

export function Navbar({ signedIn }: { signedIn: boolean }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {

    const handleScroll = () => {
      setIsScrolled(window.scrollY > 15);
    };
    const frame = requestAnimationFrame(handleScroll);
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem(STORAGE_KEY_LAST_ACTIVITY);
      }
      await fetch("/api/auth/signout", { method: "POST" }).catch(() => {});

    } catch (err) {
      console.warn("Signout error:", err);
    } finally {
      setIsSigningOut(false);
      if (typeof window !== "undefined") {
        window.location.replace("/login");
      }
    }
  };

  return (
    <header className="site-nav fixed inset-x-0 z-50 transition-all duration-300">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="nav-container">
          <div className={`nav-bar transition-all duration-300 ${isScrolled ? "on" : ""}`}>
            <div className="flex items-center justify-between h-16 px-4 sm:px-6">
              {/* Logo Brand: Theme-adaptive TradeLens logo */}
              <BrandLogo variant="horizontal" size="md" href="/" />

              {/* Desktop Navigation Links */}
              <nav className="hidden xl:flex items-center space-x-1.5 text-ui font-semibold">
                <Link href="#features" className="nav-link">
                  FEATURES
                </Link>
                <Link href="#leaks" className="nav-link">
                  BEHAVIORAL LEAKS
                </Link>
                <Link href="#rule-lab" className="nav-link">
                  RULE LAB
                </Link>
                <Link href="#charges" className="nav-link">
                  PRICING &amp; TAXES
                </Link>
                <Link href="/tilt-autopsy" className="nav-link text-accent">
                  TILT AUTOPSY
                </Link>
              </nav>

              {/* Right Action: Theme Toggle + Auth CTA */}
              <div className="hidden xl:flex items-center space-x-3">
                <ThemeToggle />
                {signedIn ? (
                  <div className="flex items-center space-x-2.5">
                    <Link
                      href="/dashboard"
                      className="button-primary text-xs py-2 px-4 flex items-center space-x-1.5"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      <span>Dashboard</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      disabled={isSigningOut}
                      className="button-outline text-xs py-2 px-3 flex items-center space-x-1.5 text-rose-600 dark:text-rose-400"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="button-outline text-xs"
                    >
                      SIGN IN
                    </Link>
                    <Link
                      href="/signup"
                      className="button-primary text-xs"
                    >
                      START FOR FREE
                    </Link>
                  </>
                )}
              </div>

              {/* Mobile Actions: Theme Toggle + Menu Hamburger */}
              <div className="flex items-center space-x-2 xl:hidden">
                <ThemeToggle />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="p-2 rounded-control text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-expanded={mobileMenuOpen}
                  aria-label="Toggle menu"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Drawer with AnimatePresence */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="xl:hidden mx-4 mt-1 rounded-panel border border-slate-200 dark:border-slate-800 bg-surface max-h-[calc(100dvh-6rem)] px-5 pt-3 pb-6 space-y-3 overflow-y-auto shadow-elevated"
          >
            <div className="flex flex-col space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Link href="#features" onClick={() => setMobileMenuOpen(false)} className="py-2 px-3 rounded-control hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                FEATURES
              </Link>
              <Link href="#leaks" onClick={() => setMobileMenuOpen(false)} className="py-2 px-3 rounded-control hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                BEHAVIORAL LEAKS
              </Link>
              <Link href="#rule-lab" onClick={() => setMobileMenuOpen(false)} className="py-2 px-3 rounded-control hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                RULE LAB
              </Link>
              <Link href="#charges" onClick={() => setMobileMenuOpen(false)} className="py-2 px-3 rounded-control hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                PRICING &amp; TAXES
              </Link>
              <Link href="/tilt-autopsy" onClick={() => setMobileMenuOpen(false)} className="py-2 px-3 rounded-control hover:bg-slate-100 dark:hover:bg-slate-800 text-accent transition-colors">
                TILT AUTOPSY
              </Link>
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
              {signedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="button-primary w-full text-center flex items-center justify-center space-x-1.5"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Go to Dashboard</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleSignOut();
                    }}
                    disabled={isSigningOut}
                    className="button-outline w-full text-center flex items-center justify-center space-x-1.5 text-rose-600 dark:text-rose-400"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
                  </button>
                </>
              ) : (
                <>
                  <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="button-outline w-full text-center">
                    SIGN IN
                  </Link>
                  <Link href="/signup" onClick={() => setMobileMenuOpen(false)} className="button-primary w-full text-center">
                    START FOR FREE
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
