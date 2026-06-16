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

  it('maps style_suggest with scope=theme to a style card', () => {
    const c = cardForToolCall('style_suggest', {
      scope: 'theme',
      mode: 'dark',
      tokens: { primary: '#ff6b35', primaryFg: '#ffffff', bg: '#0a0a0a', fg: '#fafafa', border: '#262626', muted: '#737373', danger: '#ef4444', radius: '0.5rem' },
      summary: 'Switch primary to a vibrant orange on a dark background',
    });
    expect(c?.type).toBe('style');
    if (c?.type === 'style') {
      expect(c.scope).toBe('theme');
      expect(c.mode).toBe('dark');
      expect(c.tokens?.primary).toBe('#ff6b35');
      expect(c.summary).toContain('orange');
    }
  });

  it('maps style_suggest with scope=branding to a style card', () => {
    const c = cardForToolCall('style_suggest', {
      scope: 'branding',
      platformName: 'Gallium 11',
      summary: 'Rename the platform to Gallium 11',
    });
    expect(c?.type).toBe('style');
    if (c?.type === 'style') {
      expect(c.scope).toBe('branding');
      expect(c.platformName).toBe('Gallium 11');
    }
  });

  it('maps style_suggest with scope=login to a style card', () => {
    const c = cardForToolCall('style_suggest', {
      scope: 'login',
      layout: 'solid',
      gradientFrom: '#1e3a8a',
      overlayText: 'Welcome back',
      summary: 'Use a solid deep-blue login layout',
    });
    expect(c?.type).toBe('style');
    if (c?.type === 'style') {
      expect(c.scope).toBe('login');
      expect(c.layout).toBe('solid');
    }
  });

  it('maps style_suggest with scope=portal to a style card', () => {
    const c = cardForToolCall('style_suggest', {
      scope: 'portal',
      layout: 'gradient',
      gradientFrom: '#10b981',
      gradientTo: '#0ea5e9',
      showSignup: false,
      summary: 'Teal-to-sky gradient for the beneficiary portal',
    });
    expect(c?.type).toBe('style');
    if (c?.type === 'style') {
      expect(c.scope).toBe('portal');
      expect(c.showSignup).toBe(false);
    }
  });

  it('rejects style_suggest with invalid scope', () => {
    expect(cardForToolCall('style_suggest', { scope: 'unicorn', summary: 'x' })).toBeNull();
  });
});
