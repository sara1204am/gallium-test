/**
 * Simulated response engine — the SLICE-1 stand-in for the backend.
 *
 * Faithful port of the reference prototype's `buildResponse` (app.jsx). It maps
 * a user message + role + feature flags to an {@link AssistantResponse} via a
 * keyword heuristic, and produces the same action cards the UI renders.
 *
 * This is the concrete implementation behind the {@link AssistantEngine} seam.
 * Production swaps it for a backend engine that POSTs to `/api/ai/agent` and
 * resolves on the `agent:done` WebSocket event (returning localized text +
 * structured cards). The response copy here is English demo content and is NOT
 * routed through next-intl on purpose — it represents simulated model output,
 * not app chrome. All real UI strings ARE translated (see the components).
 */

import type {
  AssistantEngine,
  AssistantResponse,
  AssistantRole,
  Conversation,
  FeaturesEnabled,
  NavigateCard,
} from './types';
import { isWriteRole } from './types';

function navCard(title: string, sub: string, dest: string, icon: string): NavigateCard {
  return { type: 'navigate', title, sub, dest, icon, cta: 'Go' };
}

export function buildResponse(
  text: string,
  role: AssistantRole,
  features: FeaturesEnabled,
): AssistantResponse {
  const t = text.toLowerCase();
  const canWrite = isWriteRole(role);
  const portal = role === 'beneficiary';

  // ----- create alert (write) -----
  if (/\balert|recordatorio|remind|aviso\b/.test(t)) {
    if (portal || !canWrite || !features.prefillAlert) {
      return {
        text: "I can show you the Alerts area, but creating alerts isn't available with your current permissions.",
        cards: portal ? [] : [navCard('Alerts', 'Administration', '/admin/alerts', 'pi-bell')],
      };
    }
    return {
      text: "Sure — I've drafted an alert for the North office team. Review the details and open the form to schedule it. I won't save it for you.",
      cards: [
        {
          type: 'form',
          entity: 'alert',
          title: 'New alert',
          dest: '/admin/alerts/new?title=Reminder%3A+North+office+sync&content=Weekly+check-in&scheduledAt=2026-06-09T09:00&recipients=role%3Anorth',
          fields: [
            { k: 'Title', v: 'Reminder: North office sync' },
            { k: 'Content', v: 'Weekly check-in for the North regional team' },
            { k: 'Type', v: 'Reminder' },
            { k: 'Priority', v: 'Normal' },
            { k: 'Scheduled', v: '9 Jun 2026, 09:00' },
            { k: 'Recipients', v: 'Role · North office' },
          ],
        },
      ],
    };
  }

  // ----- create beneficiary (write) -----
  if (/beneficiar|benef|maría lópez|maria lopez|add.*person|nuevo benef/.test(t)) {
    if (portal || !canWrite || !features.prefillBeneficiary) {
      return {
        text: "Creating beneficiaries isn't available with your permissions. I can take you to the Beneficiaries list instead.",
        cards: [navCard('Beneficiaries', 'Operations', '/beneficiaries', 'pi-users')],
      };
    }
    return {
      text: "Got it — here's the beneficiary I prepared from your message. Open the form to check the details and save.",
      cards: [
        {
          type: 'form',
          entity: 'beneficiary',
          title: 'New beneficiary',
          dest: '/beneficiaries/new?firstName=Mar%C3%ADa&lastName=L%C3%B3pez&email=maria.lopez%40example.org&phone=%2B447700900421&office=north',
          fields: [
            { k: 'First name', v: 'María' },
            { k: 'Last name', v: 'López' },
            { k: 'Email', v: 'maria.lopez@example.org' },
            { k: 'Phone', v: '+44 7700 900421' },
            { k: 'Office', v: 'Regional Office - North' },
          ],
        },
      ],
    };
  }

  // ----- run report -----
  if (/report|reporte|export|descarga|download/.test(t)) {
    return {
      text: 'Your **monthly beneficiaries report** is ready. Download it below.',
      cards: [
        {
          type: 'report',
          title: 'Monthly beneficiaries report',
          sub: 'CSV · 1,204 rows · generated just now',
          dest: '#',
        },
      ],
    };
  }

  // ----- record detail / search -----
  if (/juan|detalle|find|busca|search|record for|lookup|open the record/.test(t)) {
    return {
      text: 'I found **2 beneficiaries** matching "Juan Pérez". Which one did you mean?',
      cards: [
        { type: 'record', title: 'Juan Pérez García', sub: 'BEN-00421 · Headquarters', icon: 'pi-user', dest: '/beneficiaries/421', cta: 'Open' },
        { type: 'record', title: 'Juan Pérez Ruiz', sub: 'BEN-01188 · Regional Office - South', icon: 'pi-user', dest: '/beneficiaries/1188', cta: 'Open' },
      ],
    };
  }

  // ----- navigation -----
  if (/llévame|llevame|take me|go to|ir a|navigate|open the|llévanos|ll[ée]vame/.test(t)) {
    let dest = { title: 'Beneficiaries', sub: 'Operations', path: '/beneficiaries', icon: 'pi-users' };
    if (/report/.test(t)) dest = { title: 'Reports', sub: 'Tools', path: '/reports', icon: 'pi-chart-bar' };
    else if (/document|portal|my doc/.test(t)) dest = { title: 'Documents', sub: 'Tools', path: '/dms', icon: 'pi-folder' };
    else if (/office/.test(t)) dest = { title: 'Offices', sub: 'Administration', path: '/admin/offices', icon: 'pi-building' };
    else if (/consent/.test(t)) dest = { title: 'Consents', sub: 'Administration', path: '/admin/consent', icon: 'pi-check-circle' };
    return {
      text: `Sure — here's the shortcut to **${dest.title}**.`,
      cards: [navCard(dest.title, dest.sub, dest.path, dest.icon)],
    };
  }

  // ----- help / how-to (RAG) -----
  if (/how|cómo|como|where|dónde|donde|help|reorganis|hierarchy|consent|update|contact|qué|what/.test(t)) {
    if (/consent/.test(t))
      return {
        text: 'You can review consents under **Administration → Consents**. Each beneficiary card shows their consent status and history; use the filter to see pending ones.',
        citations: [{ title: 'Consents → Reviewing consent status' }, { title: 'Beneficiary privacy overview' }],
      };
    if (/report|export/.test(t))
      return {
        text: 'Open **Reports**, pick a report and click **Export**. You can choose CSV or PDF; large exports run in the background and you\'ll get a download link when ready.',
        citations: [{ title: 'Reports → Exporting data' }],
      };
    return {
      text: 'Go to **Offices** and use the **Tree** view. Drag an office onto another to nest it, or onto the dashed zone to move it to the top level — changes save as you go.',
      citations: [{ title: 'Managing offices → Reorganising the hierarchy' }, { title: 'Offices: drag & drop guide' }],
    };
  }

  // ----- default -----
  return {
    text:
      'I can help you find your way around, look up records, answer how-to questions' +
      (canWrite ? ', and prefill forms like new beneficiaries or alerts' : '') +
      '. What would you like to do?',
    cards: [navCard('Dashboard', 'Home', '/', 'pi-home')],
  };
}

/** Concrete simulated engine implementing the {@link AssistantEngine} seam. */
export const simulatedEngine: AssistantEngine = {
  respond: ({ text, role, features }) => buildResponse(text, role, features),
};

/* ---------- canned conversation transcripts (history demo) ---------- */

export function sampleConversations(): Conversation[] {
  return [
    { id: 'c1', title: 'Reorganising the office hierarchy', date: 'Today, 14:02' },
    { id: 'c2', title: 'New beneficiary — María López', date: 'Yesterday' },
    { id: 'c3', title: 'Monthly report export', date: 'Mon 2 Jun' },
  ];
}

export function transcriptFor(
  id: string,
  uid: () => string,
  now: number,
): import('./types').AssistantMessage[] {
  if (id === 'c1')
    return [
      { id: uid(), role: 'user', content: 'How do I reorganise the office hierarchy?', ts: now - 86_400_000 },
      {
        id: uid(),
        role: 'assistant',
        content:
          'Open **Offices** and switch to the **Tree** view. Drag any office onto another to make it a child, or onto the dashed zone at the top to move it to the top level. Changes save automatically.',
        ts: now - 86_400_000,
        citations: [{ title: 'Managing offices → Reorganising the hierarchy' }],
      },
    ];
  if (id === 'c2')
    return [
      { id: uid(), role: 'user', content: 'Add a beneficiary named María López', ts: now - 90_000_000 },
      {
        id: uid(),
        role: 'assistant',
        content: "I've drafted the beneficiary. Open the form to review and save.",
        ts: now - 90_000_000,
      },
    ];
  return [
    { id: uid(), role: 'user', content: 'Export the monthly beneficiaries report', ts: now - 200_000_000 },
    { id: uid(), role: 'assistant', content: 'Done — your report is ready to download.', ts: now - 200_000_000 },
  ];
}
