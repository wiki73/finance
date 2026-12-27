"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  PiggyBankIcon,
  ReceiptIcon,
  WalletIcon,
} from "@/components/icons";

const LINKS = [
  {
    href: "/",
    label: "Финансы",
    description: "Доходы и расходы",
    icon: WalletIcon,
  },
  {
    href: "/receipts",
    label: "Чеки",
    description: "Покупки и товары",
    icon: ReceiptIcon,
  },
  {
    href: "/savings",
    label: "Сбережения",
    description: "Счета и прогноз",
    icon: PiggyBankIcon,
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/finance");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function MainNav() {
  const pathname = usePathname();

  return (
    <nav className="main-nav" aria-label="Основные разделы">
      {LINKS.map((link) => {
        const active = isActive(pathname, link.href);
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`main-nav-link${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <span className="main-nav-icon" aria-hidden="true">
              <Icon width={19} height={19} />
            </span>
            <span className="main-nav-copy">
              <strong>{link.label}</strong>
              <small>{link.description}</small>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
