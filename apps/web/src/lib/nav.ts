// Single, client-safe source of navigation items (Phase 2).
//
// Imported by BOTH the command palette (`'use client'`) and the AI navigation
// tool (server). It must never import from `@/server/*` so the client can
// consume it without crossing the server/client boundary. The two historical
// modules — `components/CommandPalette/navigation-items.ts` and
// `server/ai/tools/navigation.tools.ts` — now re-export from here, so this is
// the only place the list is defined.

export interface NavItem {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  href: string;
  /** Optional ACL permission, for permission-aware quick-access. */
  permission?: string;
  /** Optional PrimeReact icon class. */
  icon?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'nav.home', name: 'Home', description: 'Go to the home dashboard', keywords: ['home', 'dashboard', 'inicio', 'start'], href: '/', icon: 'pi pi-home' },
  { id: 'nav.reports', name: 'Reports', description: 'Run and create reports', keywords: ['reports', 'reportes', 'informes', 'run'], href: '/reports', icon: 'pi pi-chart-bar' },
  { id: 'nav.dms', name: 'Documents', description: 'Document management system', keywords: ['documents', 'dms', 'documentos', 'files', 'archivos'], href: '/dms', icon: 'pi pi-folder' },
  { id: 'nav.settings', name: 'Settings', description: 'Account and app settings', keywords: ['settings', 'ajustes', 'preferences', 'account'], href: '/settings', icon: 'pi pi-cog' },
  { id: 'nav.profile', name: 'Profile', description: 'Edit profile and preferences', keywords: ['profile', 'perfil', 'avatar', 'name'], href: '/settings/profile', icon: 'pi pi-user' },
  { id: 'nav.security', name: 'Security', description: 'Passkeys, passwords, 2FA', keywords: ['security', 'seguridad', 'password', 'passkey'], href: '/settings/security', icon: 'pi pi-shield' },
  { id: 'nav.login', name: 'Sign in', description: 'Go to the login page', keywords: ['login', 'signin', 'sign in', 'entrar', 'acceder'], href: '/login', icon: 'pi pi-sign-in' },
];
