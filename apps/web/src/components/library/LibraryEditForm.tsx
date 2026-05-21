'use client';

import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { libraryEditSchema, type LibraryEditFormData } from '@ga10/shared';
import { updateLibraryItem, type LibraryItem } from '@/lib/api/library';

import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Chips } from 'primereact/chips';
import { Calendar } from 'primereact/calendar';
import { classNames } from 'primereact/utils';

export function LibraryEditForm({
  item,
  onUpdated,
}: {
  item: LibraryItem;
  onUpdated: (item: LibraryItem) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { control, handleSubmit, formState: { errors } } = useForm<LibraryEditFormData>({
    resolver: zodResolver(libraryEditSchema),
    defaultValues: {
      name: item.name,
      description: item.description ?? '',
      categoryCt: item.categoryCt ?? '',
      tags: item.tags || [],
      url: item.url ?? '',
      expiresAt: item.expiresAt ? new Date(item.expiresAt) : null,
    },
  });

  const onSubmit = async (data: LibraryEditFormData) => {
    setBusy(true);
    setError(null);
    try {
      const tagsArray = data.tags || [];
      
      const updated = await updateLibraryItem(item.id, {
        name: data.name,
        description: data.description || undefined,
        categoryCt: data.categoryCt || undefined,
        tags: tagsArray.length > 0 ? tagsArray : undefined,
        url: data.url || undefined,
        expiresAt: data.expiresAt ? data.expiresAt.toISOString() : undefined,
      });
      onUpdated(updated);
    } catch (e: any) {
      setError(e.message || 'Failed to update item');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 library-edit-form">
      <style>{`
        .library-edit-form .p-inputtext:enabled:hover,
        .library-edit-form .p-chips:not(.p-disabled):hover > .p-chips-multiple-container {
          border-color: var(--color-border) !important;
        }

        .library-edit-form .p-inputtext:enabled:focus,
        .library-edit-form .p-chips.p-focus > .p-chips-multiple-container {
          box-shadow: 0 0 0 1px var(--color-fg) !important;
          border-color: var(--color-fg) !important;
        }
      `}</style>
      {error && <div className="text-red-500 text-sm">{error}</div>}
      
      <div className="flex flex-col gap-2">
        <label htmlFor="name" className="text-sm font-medium text-gray-700 dark:text-gray-300">Name</label>
        <Controller
          name="name"
          control={control}
          render={({ field, fieldState }) => (
            <InputText
              id={field.name}
              {...field}
              className={classNames('w-full', { 'p-invalid': fieldState.error })}
            />
          )}
        />
        {errors.name && <small className="text-red-500">{errors.name.message}</small>}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="description" className="text-sm font-medium text-gray-700 dark:text-gray-300">Description</label>
        <Controller
          name="description"
          control={control}
          render={({ field: { value, ...field }, fieldState }) => (
            <InputTextarea
              id={field.name}
              {...field}
              value={value ?? ''}
              rows={3}
              className={classNames('w-full', { 'p-invalid': fieldState.error })}
              autoResize
            />
          )}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="categoryCt" className="text-sm font-medium text-gray-700 dark:text-gray-300">Category</label>
        <Controller
          name="categoryCt"
          control={control}
          render={({ field: { value, ...field }, fieldState }) => (
            <InputText
              id={field.name}
              {...field}
              value={value ?? ''}
              className={classNames('w-full', { 'p-invalid': fieldState.error })}
            />
          )}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="tags" className="text-sm font-medium text-gray-700 dark:text-gray-300">Tags</label>
        <Controller
          name="tags"
          control={control}
          render={({ field: { value, onChange, ...field }, fieldState }) => (
            <Chips
              id={field.name}
              {...field}
              value={value ?? []}
              onChange={(e) => onChange(e.value)}
              className={classNames('w-full', { 'p-invalid': fieldState.error })}
              pt={{
                container: { className: 'w-full' },
                input: { className: 'w-full' }
              }}
            />
          )}
        />
      </div>

      {item.type === 'link' && (
        <div className="flex flex-col gap-2">
          <label htmlFor="url" className="text-sm font-medium text-gray-700 dark:text-gray-300">URL</label>
          <Controller
            name="url"
            control={control}
            render={({ field: { value, ...field }, fieldState }) => (
              <InputText
                id={field.name}
                {...field}
                type="url"
                value={value ?? ''}
                className={classNames('w-full', { 'p-invalid': fieldState.error })}
              />
            )}
          />
          {errors.url && <small className="text-red-500">{errors.url.message}</small>}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="expiresAt" className="text-sm font-medium text-gray-700 dark:text-gray-300">Expires At</label>
        <Controller
          name="expiresAt"
          control={control}
          render={({ field: { value, onChange, ...field }, fieldState }) => (
            <Calendar
              id={field.name}
              {...field}
              value={value}
              onChange={(e) => onChange(e.value)}
              showTime
              hourFormat="24"
              className={classNames('w-full', { 'p-invalid': fieldState.error })}
              pt={{
                input: { className: 'w-full' }
              }}
            />
          )}
        />
      </div>

      <div className="flex justify-end pt-4">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex justify-center rounded-md border border-transparent bg-indigo-600 py-2 px-4 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50"
        >
          {busy ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
