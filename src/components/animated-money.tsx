"use client";

import { useEffect, useRef, useState } from "react";

import { formatMoney } from "@/lib/format";

type AnimatedMoneyProps = {
  amount: number;
  currency?: string;
  className?: string;
  signed?: boolean;
};

export function AnimatedMoney({
  amount,
  currency = "RUB",
  className,
  signed = false,
}: AnimatedMoneyProps) {
  const [display, setDisplay] = useState(amount);
  const previousRef = useRef(0);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      previousRef.current = amount;
      setDisplay(amount);
      return;
    }

    const from = previousRef.current;
    const to = amount;
    const startedAt = performance.now();
    const duration = 520;
    let frame = 0;

    function tick(now: number) {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    previousRef.current = to;
    return () => cancelAnimationFrame(frame);
  }, [amount]);

  const formatted = formatMoney(Math.abs(display), currency);
  const prefix = signed ? (display > 0 ? "+" : display < 0 ? "−" : "") : "";

  return (
    <span className={className}>
      {prefix}
      {formatted}
    </span>
  );
}
