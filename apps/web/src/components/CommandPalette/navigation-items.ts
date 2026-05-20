// Client-safe navigation items for the command palette.
//
// The same shape is also exposed server-side at `src/server/ai/tools/
// navigation.tools.ts` for use by the AI navigation tool. This duplicate
// exists so the `'use client'` palette never imports across the
// server/client boundary.

export interface NavigationItem {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  href: string;
}

export const NAVIGATION_ITEMS: NavigationItem[] = [
  { id: 'nav.home', name: 'Home', description: 'Go to the home dashboard', keywords: ['home', 'dashboard', 'inicio', 'start'], href: '/' },
  { id: 'nav.forms', name: 'Forms', description: 'Browse and fill forms', keywords: ['forms', 'formularios', 'fill', 'rellenar'], href: '/forms' },
  { id: 'nav.reports', name: 'Reports', description: 'Run and create reports', keywords: ['reports', 'reportes', 'informes', 'run'], href: '/reports' },
  { id: 'nav.dms', name: 'Documents', description: 'Document management system', keywords: ['documents', 'dms', 'documentos', 'files', 'archivos'], href: '/dms' },
  { id: 'nav.settings', name: 'Settings', description: 'Account and app settings', keywords: ['settings', 'ajustes', 'preferences', 'account'], href: '/settings' },
  { id: 'nav.profile', name: 'Profile', description: 'Edit profile and preferences', keywords: ['profile', 'perfil', 'avatar', 'name'], href: '/settings/profile' },
  { id: 'nav.security', name: 'Security', description: 'Passkeys, passwords, 2FA', keywords: ['security', 'seguridad', 'password', 'passkey'], href: '/settings/security' },
  { id: 'nav.login', name: 'Sign in', description: 'Go to the login page', keywords: ['login', 'signin', 'sign in', 'entrar', 'acceder'], href: '/login' },
];
