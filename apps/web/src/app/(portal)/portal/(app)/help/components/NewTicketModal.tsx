'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ticketCreateSchema, type TicketCreateInput } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Modal } from '@/components/portal/ui/Modal';
import { Field } from '@/components/portal/ui/Field';
import { Input } from '@/components/portal/ui/Input';
import { Textarea } from '@/components/portal/ui/Textarea';
import { Select } from '@/components/portal/ui/Select';
import { Button } from '@/components/portal/ui/Button';
import type { TicketDetailDto } from '@/server/services/portal-help.service';

interface NewTicketModalProps {
  onClose: () => void;
  onCreated: (ticket: TicketDetailDto) => void;
}

const CATEGORIES = ['Account', 'Documents', 'Forms', 'Privacy', 'Other'] as const;

export function NewTicketModal({ onClose, onCreated }: NewTicketModalProps) {
  const t = useTranslations('portal.help');
  const tProfile = useTranslations('portal.profile');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    watch,
  } = useForm<TicketCreateInput>({
    resolver: zodResolver(ticketCreateSchema),
    defaultValues: { priority: 'MEDIUM' },
  });

  const body = watch('body') ?? '';

  async function onSubmit(data: TicketCreateInput) {
    try {
      const res = await portalApi.post<{ ticket: TicketDetailDto }>(
        '/api/portal/help/tickets',
        data,
      );
      onCreated(res.ticket);
    } catch (err) {
      const code = err instanceof PortalApiError ? err.code : 'generic';
      setError('root', { message: code });
    }
  }

  return (
    <Modal
      title={t('newTicket')}
      onClose={onClose}
      width={520}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {tProfile('cancel')}
          </Button>
          <Button type="submit" form="new-ticket-form" loading={isSubmitting}>
            {t('ticketSend')}
          </Button>
        </div>
      }
    >
      <form id="new-ticket-form" onSubmit={handleSubmit(onSubmit)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field
            label={t('ticketSubject')}
            required
            htmlFor="ticket-subject"
            error={errors.subject?.message}
          >
            <Input
              id="ticket-subject"
              icon="tag"
              error={!!errors.subject}
              {...register('subject')}
            />
          </Field>

          <Field
            label={t('ticketCategory')}
            htmlFor="ticket-category"
          >
            <Select id="ticket-category" {...register('categoryCt')}>
              <option value="">—</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={t('ticketBody')}
            required
            htmlFor="ticket-body"
            error={errors.body?.message}
          >
            <Textarea
              id="ticket-body"
              rows={5}
              maxLength={5000}
              value={body}
              error={!!errors.body}
              {...register('body')}
            />
          </Field>

          {errors.root && (
            <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errors.root.message}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
