import React from 'react';
import { Check, LogOut, Palette, X } from 'lucide-react';
import { getFirebaseProjectInfo } from '../lib/firebase';
import type { ThemeAccent, ThemeSurface } from '../types';

interface ThemeModalProps {
  open: boolean;
  onClose: () => void;
  surface: ThemeSurface;
  accent: ThemeAccent;
  userEmail: string;
  onChangeTheme: (surface: ThemeSurface, accent: ThemeAccent) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const SURFACES: { id: ThemeSurface; label: string; desc: string; swatch: string }[] = [
  { id: 'slate', label: 'Slate Light', desc: 'Crisp daylight neutral', swatch: '#f8fafc' },
  { id: 'paper', label: 'Warm Paper', desc: 'Editorial daylight surface', swatch: '#f7f6f2' },
  { id: 'midnight', label: 'Midnight Dark', desc: 'Low-glare dark workspace', swatch: '#0b1120' },
];

const ACCENTS: { id: ThemeAccent; label: string; hex: string }[] = [
  { id: 'cobalt', label: 'Cobalt', hex: '#2563eb' },
  { id: 'emerald', label: 'Emerald', hex: '#059669' },
  { id: 'amber', label: 'Amber', hex: '#d97706' },
  { id: 'crimson', label: 'Crimson', hex: '#dc2626' },
];

export const ThemeModal: React.FC<ThemeModalProps> = ({
  open,
  onClose,
  surface,
  accent,
  userEmail,
  onChangeTheme,
  onSignOut,
}) => {
  if (!open) return null;
  const fbInfo = getFirebaseProjectInfo();

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4">
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border p-6 space-y-5 shadow-xl"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
          color: 'var(--ap-text)',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4" />
            <h3 className="font-display text-base font-bold">Themes & Account</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close theme settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-semibold" style={{ color: 'var(--ap-text-muted)' }}>
            Surface Mode
          </div>
          <div className="grid grid-cols-3 gap-2">
            {SURFACES.map((s) => {
              const active = surface === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChangeTheme(s.id, accent)}
                  className="rounded-xl border p-3 text-left space-y-1.5 cursor-pointer transition-colors"
                  style={{
                    borderColor: active ? 'var(--ap-accent)' : 'var(--ap-border)',
                    backgroundColor: active ? 'var(--ap-accent-soft)' : 'var(--ap-bg)',
                  }}
                >
                  <div
                    className="h-5 w-full rounded-md border"
                    style={{ backgroundColor: s.swatch, borderColor: 'var(--ap-border)' }}
                  />
                  <div className="text-xs font-semibold">{s.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-semibold" style={{ color: 'var(--ap-text-muted)' }}>
            Accent Color
          </div>
          <div className="grid grid-cols-4 gap-2">
            {ACCENTS.map((a) => {
              const active = accent === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onChangeTheme(surface, a.id)}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold cursor-pointer"
                  style={{
                    borderColor: active ? a.hex : 'var(--ap-border)',
                    backgroundColor: active ? 'var(--ap-accent-soft)' : 'var(--ap-bg)',
                  }}
                >
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: a.hex }}
                  />
                  <span>{a.label}</span>
                  {active && <Check className="h-3 w-3 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="rounded-xl border p-3.5 space-y-1.5 text-xs"
          style={{
            borderColor: 'var(--ap-border)',
            backgroundColor: 'var(--ap-bg)',
            color: 'var(--ap-text-muted)',
          }}
        >
          <div className="font-semibold" style={{ color: 'var(--ap-text)' }}>
            Signed in as {userEmail}
          </div>
          <div className="font-mono truncate">Project: {fbInfo.projectId}</div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/30 text-sm font-semibold text-red-500 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
};
