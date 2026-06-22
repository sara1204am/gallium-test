import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import {
  Banner,
  EmptyState,
  ErrorBox,
  IconButton,
  Menu,
  Segment,
  Skeleton,
  Switch,
  Tag,
} from '@/components/databrowser-ui';

// Workshop for the bespoke `.g-*` primitives that back the DataBrowser +
// Library redesign (Spec B QI3). Proves the Storybook + gallium.css pipeline.

function Gallery() {
  const [on, setOn] = useState(true);
  const [view, setView] = useState<'table' | 'card' | 'kanban'>('card');

  return (
    <div className="g-app" style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: 24, minHeight: 'unset' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Tag tone="message" dot>
          Message
        </Tag>
        <Tag tone="notification" dot>
          Active
        </Tag>
        <Tag tone="warning" dot>
          Pending
        </Tag>
        <Tag tone="error" dot>
          Suspended
        </Tag>
        <Tag tone="outline">Outline</Tag>
        <Tag tone="code">BEN-10001</Tag>
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <Switch checked={on} onChange={setOn} label="Summary row" />
        <Segment
          value={view}
          onChange={setView}
          options={[
            { value: 'table', icon: 'logs', iconOnly: true, title: 'Table' },
            { value: 'card', icon: 'template', iconOnly: true, title: 'Cards' },
            { value: 'kanban', icon: 'catalogs', iconOnly: true, title: 'Kanban' },
          ]}
        />
        <IconButton icon="refresh" title="Refresh" />
        <IconButton icon="download" title="Export" active />
        <Menu
          trigger={(_open, toggle) => (
            <button type="button" className="g-btn g-btn-secondary" onClick={toggle}>
              Actions
            </button>
          )}
          items={[
            { label: 'Open', icon: 'eye', onClick: () => {} },
            { label: 'Edit', icon: 'edit', onClick: () => {} },
            { sep: true },
            { label: 'Delete', icon: 'trash', danger: true, onClick: () => {} },
          ]}
        />
      </div>

      <Banner tone="info" icon="info" title="You're offline." sub="Showing cached data." />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div className="g-card g-card-pad">
          <Skeleton width="60%" height={16} />
          <div style={{ height: 8 }} />
          <Skeleton rows={3} />
        </div>
        <ErrorBox title="Load failed" message="GET /api/beneficiaries returned 500." retryLabel="Retry" onRetry={() => {}} />
      </div>

      <div className="g-card">
        <EmptyState
          icon="search"
          title="No matching records"
          sub="Try adjusting or clearing your filters to see more results."
          cta={{ label: 'Clear filters', icon: 'x', onClick: () => {} }}
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof Gallery> = {
  title: 'databrowser-ui/Primitives',
  component: Gallery,
  parameters: { layout: 'fullscreen' },
};
export default meta;

export const Gallery_: StoryObj<typeof Gallery> = { name: 'Gallery' };
