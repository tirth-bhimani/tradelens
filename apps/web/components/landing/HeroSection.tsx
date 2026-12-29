"use client";

import Image from "next/image";
import { MarketTicker } from "./MarketTicker";
import Link from "next/link";
import { useState, useEffect } from "react";
import { ArrowRight, Activity } from "lucide-react";
import { motion } from "framer-motion";
import { HeroDashboardGraphic } from "./HeroDashboardGraphic";

const TRADING_SEGMENTS = [
  { name: "Equity Intraday", color: "bg-blue-500" },
  { name: "F&O Index Options", color: "bg-emerald-500" },
  { name: "Stock Futures", color: "bg-slate-500" },
  { name: "Commodity & MCX", color: "bg-amber-500" },
  { name: "CSV & Excel Ledgers", color: "bg-slate-700" },
];

const ROTATING_WORDS = ["Journal", "Backtest", "Replay", "Audit Leaks", "Autopsy Tilt"];

export function HeroSection() {
  const [wordIndex, setWordIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % ROTATING_WORDS.length);
    }, 2400);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <section className="home-hero">
        <div className="hero-layout">
          {/* Left Column: Value Proposition with Motion Stagger */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="hero-copy space-y-6"
          >
            {/* "The Unfair Advantage" Interactive Folder Fan-Out Cards */}
            <div>
              <button
                type="button"
                className="adv-tag group cursor-pointer"
                aria-label="The Unfair Advantage"
                onClick={() => {
                  const target = document.getElementById("features");
                  target?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                <span className="adv-icon" aria-hidden="true">
                  {/* Fanning Card 1: Replay Engine */}
                  <span
                    className="adv-card c1 flex flex-col justify-between p-1 bg-gradient-to-br from-blue-950 to-slate-900 border-blue-400/40 text-[6px] text-blue-300 tabular-nums font-bold"
                  >
                    <span>REPLAY</span>
                    <span className="text-emerald-400">+₹94K</span>
                  </span>

                  {/* Fanning Card 2: Tilt Autopsy */}
                  <span
                    className="adv-card c2 flex flex-col justify-between p-1 bg-gradient-to-br from-rose-950 to-slate-900 border-rose-400/40 text-[6px] text-rose-300 tabular-nums font-bold"
                  >
                    <span>AUTOPSY</span>
                    <span className="text-rose-400">-₹38K</span>
                  </span>

                  {/* Fanning Card 3: Rule Lab */}
                  <span
                    className="adv-card c3 flex flex-col justify-between p-1 bg-gradient-to-br from-amber-950 to-slate-900 border-amber-400/40 text-[6px] text-amber-300 tabular-nums font-bold"
                  >
                    <span>70/30</span>
                    <span className="text-emerald-400">ALPHA</span>
                  </span>

                  {/* Fanning Card 4: Sec 288B Tax */}
                  <span
                    className="adv-card c4 flex flex-col justify-between p-1 bg-gradient-to-br from-emerald-950 to-slate-900 border-emerald-400/40 text-[6px] text-emerald-300 tabular-nums font-bold"
                  >
                    <span>TAX 288B</span>
                    <span className="text-sky-300">0% ERR</span>
                  </span>

                  {/* Golden Folder with Perspective 3D Flap */}
                  <svg className="adv-folder-svg" width="26" height="21" viewBox="0 0 26 21" fill="none">
                    <defs>
                      <linearGradient id="afb-Rlm" x1="13" y1="7" x2="13" y2="21" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#FFE060" />
                        <stop offset="44%" stopColor="#FFC018" />
                        <stop offset="100%" stopColor="#D88000" />
                      </linearGradient>
                      <linearGradient id="aff-Rlm" x1="13" y1="5.5" x2="13" y2="12" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#FFEE80" />
                        <stop offset="100%" stopColor="#FFC820" />
                      </linearGradient>
                      <linearGradient id="aft-Rlm" x1="6" y1="3" x2="6" y2="8" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#FFE880" />
                        <stop offset="100%" stopColor="#FFBB18" />
                      </linearGradient>
                    </defs>
                    <rect x="1" y="7.5" width="24" height="12.5" rx="2" fill="url(#afb-Rlm)" />
                    <rect x="1" y="7.5" width="24" height="2.5" rx="1" fill="rgba(255,244,138,0.38)" />
                    <rect x="2" y="18.5" width="22" height="1" rx="0.5" fill="rgba(0,0,0,0.16)" />
                    <path d="M1 8.5 L1 5.5 Q1 3.5 2.5 3.5 L9.5 3.5 Q11.2 3.5 12 6 L13 8.5 Z" fill="url(#aft-Rlm)" />
                    <path d="M2 8 L2 6.2 Q2 5 3 5 L9 5 Q10.2 5 10.8 6.5 L11.5 8 Z" fill="rgba(255,252,172,0.28)" />
                    <g className="adv-flap">
                      <rect x="1" y="5.5" width="24" height="5.5" rx="1.5" fill="url(#aff-Rlm)" />
                      <rect x="1" y="5.5" width="24" height="2" rx="1" fill="rgba(255,252,190,0.62)" />
                    </g>
                  </svg>
                </span>

                <span>The Unfair Advantage</span>
                <span className="adv-sep" />
                <span className="adv-arrow">→</span>
              </button>
            </div>

            {/* Main Headline with Smooth Rotating Word */}
            <motion.h1
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.5 }}
              className="hero-title"
            >
              <span>Stop trading on emotion.</span> <br />
              <span className="text-slate-800 dark:text-slate-100">The #1 platform to </span><br />
              <span className="hero-action">
                <span
                  key={wordIndex}
                  className="hero-rotating-word"
                >
                  {ROTATING_WORDS[wordIndex]}
                </span>
              </span>
              <span className="text-slate-800 dark:text-slate-100"> your trades.</span>
            </motion.h1>

            {/* Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.5 }}
              className="hero-description"
            >
              Import your Zerodha, Groww, AngelOne, or Dhan tradebook. Uncover the exact rupee cost of revenge entries, overtrading, and tilt with forensic precision. Replay rules with 70/30 out-of-sample rigor.
            </motion.p>

            {/* CTA Group: TradersJournal Signature Liquid Circle Buttons */}
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35, duration: 0.5 }}
              className="hero-buttons"
            >
              <Link
                href="/signup"
                className="button-primary text-sm"
              >
                <span>Import Tradebook Free</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href="#leaks"
                className="button-outline text-sm"
              >
                <span>Audit 4 Deadly Leaks</span>
              </Link>
            </motion.div>

            {/* Supported Trading Segments */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.45, duration: 0.6 }}
              className="hero-segments"
            >
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5 uppercase tracking-wider">
                Indian Broker &amp; Exchange Ingestion
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                {TRADING_SEGMENTS.map((seg) => (
                  <span
                    key={seg.name}
                    className="px-2.5 py-1 rounded-small bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${seg.color}`} /> {seg.name}
                  </span>
                ))}
              </div>
            </motion.div>
          </motion.div>

          <div className="hero-scene" aria-hidden="true">
            <Image src="/trading-studio.png" alt="" width={1024} height={1024}
              sizes="(min-width: 960px) 58vw, 100vw" preload />
          </div>
        </div>
      </section>
      <MarketTicker />
      <div id="features" className="terminal-preview">
        <div className="terminal-status">
          <div className="inline-flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>70/30 OOS Replay Verified</span>
          </div>
          <div className="inline-flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-accent" />
            <span>Forensic Cascade Intercept Active</span>
          </div>
        </div>
        <HeroDashboardGraphic />
      </div>
    </>
  );
}
