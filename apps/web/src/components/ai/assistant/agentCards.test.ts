import { describe, expect, it } from 'vitest';
import { cardForToolCall } from '@ga10/shared';

describe('cardForToolCall (agent tool-call → action card)', () => {
  it('maps navigate', () => {
    const c = cardForToolCall('navigate', { title: 'Beneficiaries', dest: '/beneficiaries', icon: 'pi-users' });
    expect(c).toMatchObject({ type: 'navigate', title: 'Beneficiaries', dest: '/beneficiaries', cta: 'Go' });
  });

  it('maps prefill_beneficiary to a form card with an encoded deep-link', () => {
    const c = cardForToolCall('prefill_beneficiary', { firstName: 'María', lastName: 'López', office: 'north' });
    expect(c?.type).toBe('form');
    if (c?.type === 'form') {
      expect(c.entity).toBe('beneficiary');
      expect(c.dest).toContain('/beneficiaries/new?');
      expect(c.dest).toContain('firstName=Mar%C3%ADa');
      expect(c.fields).toEqual(
        expect.arrayContaining([{ k: 'First name', v: 'María' }, { k: 'Last name', v: 'López' }]),
      );
    }
  });

  it('maps prefill_alert to a form card', () => {
    const c = cardForToolCall('prefill_alert', { title: 'North sync', recipients: 'role:north' });
    expect(c?.type).toBe('form');
    if (c?.type === 'form') {
      expect(c.entity).toBe('alert');
      expect(c.dest).toContain('/admin/alerts/new?title=North');
    }
  });

  it('maps run_report and search_records', () => {
    expect(cardForToolCall('run_report', { title: 'Monthly' })).toMatchObject({ type: 'report', title: 'Monthly' });
    const s = cardForToolCall('search_records', { query: 'Juan' });
    expect(s).toMatchObject({ type: 'navigate', dest: '/beneficiaries?q=Juan' });
  });

  it('returns null for unknown tools and navigate without dest', () => {
    expect(cardForToolCall('delete_everything', {})).toBeNull();
    expect(cardForToolCall('navigate', {})).toBeNull();
  });
});
