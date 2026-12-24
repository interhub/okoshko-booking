import type { ReactNode } from 'react';
import '../styles/forms.css';
import { SiteHeader } from './SiteHeader.tsx';

/** A wall with one white panel: registration and signing in. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wall auth-screen">
      <SiteHeader />
      <main className="auth-panel reveal">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}
