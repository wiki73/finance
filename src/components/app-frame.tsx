import Link from "next/link";

import { BottomNav } from "@/components/bottom-nav";
import { MainNav } from "@/components/main-nav";
import { PwaControls } from "@/components/pwa-controls";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  ArrowUpRightIcon,
  LayersIcon,
  WalletIcon,
} from "@/components/icons";

export function AppFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="ambient-scene" aria-hidden="true">
        <span className="ambient-orb ambient-orb-1" />
        <span className="ambient-orb ambient-orb-2" />
        <span className="ambient-orb ambient-orb-3" />
      </div>

      <div className="app-shell">
        <a className="skip-link" href="#main-content">
          Перейти к содержимому
        </a>

        <aside className="app-sidebar" aria-label="Навигация приложения">
          <Link href="/" className="brand sidebar-brand" aria-label="Траты — на главную">
            <span className="brand-mark" aria-hidden="true">
              <WalletIcon width={22} height={22} />
            </span>
            <span className="brand-copy">
              <strong>Траты</strong>
              <small>finance studio</small>
            </span>
          </Link>

          <p className="sidebar-label">Рабочее пространство</p>
          <MainNav />

          <section className="sidebar-promo" aria-labelledby="sidebar-promo-title">
            <span className="sidebar-promo-icon" aria-hidden="true">
              <LayersIcon width={18} height={18} />
            </span>
            <p className="sidebar-promo-kicker">Финансовая аналитика</p>
            <strong id="sidebar-promo-title">Траты под контролем</strong>
            <p>Структура расходов, динамика и сравнение месяцев.</p>
            <div className="sidebar-promo-bars" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <Link href="/finance/analytics" className="sidebar-promo-link">
              Открыть аналитику
              <ArrowUpRightIcon width={14} height={14} />
            </Link>
          </section>

          <div className="sidebar-bottom">
            <div className="sidebar-status">
              <span className="status-dot" aria-hidden="true" />
              <div>
                <strong>Локальное хранилище</strong>
                <small>Данные на вашем сервере</small>
              </div>
            </div>
          </div>
        </aside>

        <div className="app-content">
          <header className="app-topbar">
            <Link href="/" className="brand mobile-brand" aria-label="Траты — на главную">
              <span className="brand-mark" aria-hidden="true">
                <WalletIcon width={20} height={20} />
              </span>
              <span className="brand-copy">
                <strong>Траты</strong>
              </span>
            </Link>

            <div className="topbar-status">
              <span className="status-dot" aria-hidden="true" />
              Личный финансовый дашборд
            </div>

            <div className="topbar-right">
              <PwaControls />
              <ThemeToggle />
              <div className="profile-chip">
                <span className="profile-avatar" aria-hidden="true">
                  Т
                </span>
                <div className="profile-copy">
                  <strong>Личные финансы</strong>
                  <small>Локальный доступ</small>
                </div>
              </div>
            </div>
          </header>

          <main id="main-content" className="app-main">
            {children}
          </main>

          <footer className="site-footer">
            <span>Траты · личный финансовый трекер</span>
            <span className="footer-note">Данные хранятся на вашем сервере</span>
          </footer>
        </div>
      </div>

      <BottomNav />
    </>
  );
}
