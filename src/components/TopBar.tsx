import React from 'react';
import {
  BookOpen,
  History,
  MonitorPlay,
  PictureInPicture2,
  Smartphone,
} from 'lucide-react';
import type { AppTab } from '../types/translator';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenFloatingOverlay: () => void;
  isFloatingOpen: boolean;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'studio', label: 'Estúdio', icon: MonitorPlay },
  { id: 'glossary', label: 'Glossário', icon: BookOpen },
  { id: 'history', label: 'Histórico', icon: History },
  { id: 'platforms', label: 'Plataformas', icon: Smartphone },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenFloatingOverlay,
  isFloatingOpen,
}) => {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0D1117]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('studio')}
            className="font-display whitespace-nowrap shrink-0 text-lg font-semibold tracking-tight text-[#EDF2F7] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4FA3E3]"
          >
            HibiLente
          </button>

          {/* Zone 2: Clean single-line text nav links (desktop) */}
          <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative whitespace-nowrap shrink-0 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4FA3E3] ${
                    isActive
                      ? 'text-[#EDF2F7]'
                      : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#4FA3E3]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenFloatingOverlay}
              className="flex min-h-[38px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#4FA3E3] px-3.5 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4FA3E3] sm:px-4"
            >
              <PictureInPicture2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isFloatingOpen ? 'Fechar Flutuante' : 'Janela Flutuante'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile ergonomic bottom tab bar */}
      <nav
        aria-label="Navegação móvel"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#0D1117]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#4FA3E3] ${
                  isActive ? 'text-[#4FA3E3]' : 'text-[#94A3B8]'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
