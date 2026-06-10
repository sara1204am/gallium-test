'use client';

// Dashboard Builder — activity-feed renderer (port of the prototype
// `FeedWidget`). Renders `FeedData.rows` as `.feed__row` entries with a
// tone-tinted dot. The foundation `FeedRow` carries no icon/tone, so we derive
// a stable icon + tone per module (mirroring the prototype's ACTIVITY data) and
// fall back to a neutral default.

import type { FeedData, FeedRow, WidgetTone } from '@ga10/shared';

import { EmptyState } from './WidgetStates';
import { toneStyle } from './widget-shared';

export interface ActivityFeedWidgetProps {
  data: FeedData;
}

/** Per-module icon + tone (mirrors the prototype ACTIVITY rows). */
const MODULE_VISUAL: Record<string, { icon: string; tone: WidgetTone }> = {
  Beneficiaries: { icon: 'pi-users', tone: 'blue' },
  Documents: { icon: 'pi-folder', tone: 'violet' },
  Forms: { icon: 'pi-pencil', tone: 'green' },
  Library: { icon: 'pi-book', tone: 'amber' },
  Offices: { icon: 'pi-building', tone: 'blue' },
};

function visualFor(module: string): { icon: string; tone: WidgetTone } {
  return MODULE_VISUAL[module] ?? { icon: 'pi-circle-fill', tone: 'cyan' };
}

export function ActivityFeedWidget({ data }: ActivityFeedWidgetProps): React.JSX.Element {
  const rows: FeedRow[] = data.rows ?? [];
  if (!rows.length) return <EmptyState />;

  return (
    <div>
      {rows.map((a, i) => {
        const visual = visualFor(a.module);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: feed rows are positional, no stable id in payload
          <div key={i} className="feed__row">
            <div className="feed__dot" style={toneStyle(visual.tone)}>
              <i className={`pi ${visual.icon}`} style={{ fontSize: 12 }} />
            </div>
            <div className="feed__body">
              <div className="feed__txt">
                <b>{a.actor}</b> {a.action} <b>{a.target}</b> in {a.module}
              </div>
              <div className="feed__time">{a.when}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
