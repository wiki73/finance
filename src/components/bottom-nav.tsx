"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PiggyBankIcon, ReceiptIcon, WalletIcon } from "@/components/icons";

const LINKS = [
  { href: "/", label: "Финансы", icon: WalletIcon },
  { href: "/receipts", label: "Чеки", icon: ReceiptIcon },
  { href: "/savings", label: "Сбережения", icon: PiggyBankIcon },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/finance");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="bottom-nav" aria-label="Мобильная навигация">
      {LINKS.map((link) => {
        const active = isActive(pathname, link.href);
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`bottom-nav-link${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              <Icon width={21} height={21} />
            </span>
            <span>{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
