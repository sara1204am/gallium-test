'use client';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { ReportButton } from '@/components/reports/viewer/ReportButton';

interface TemplateRow {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  isPublished: boolean;
  createdAt: Date;
  versions: { id: string }[];
}

interface Props {
  templates: TemplateRow[];
}

export default function TemplatesTable({ templates }: Props) {
  const t = useTranslations('reports.templates');
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function handleDelete(tmpl: TemplateRow) {
    confirmDialog({
      message: `¿Eliminár la plantilla "${tmpl.name}"? Esta acción no se puede deshacer.`,
      header: 'Eliminar plantilla',
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      accept: async () => {
        setDeletingId(tmpl.id);
        try {
          const csrf = document.cookie
            .split(';')
            .map((c) => c.trim())
            .find((c) => c.startsWith('zn45_csrf='))
            ?.split('=')[1];

          const res = await fetch(`/api/reports/templates/${tmpl.id}`, {
            method: 'DELETE',
            headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
          });
          if (!res.ok) throw new Error('Error al eliminar');
          router.refresh();
        } catch {
          // surface error minimally — user can retry
          alert('No se pudo eliminar la plantilla. Intentá de nuevo.');
        } finally {
          setDeletingId(null);
        }
      },
    });
  }

  return (
    <>
      <ConfirmDialog />
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-gray-500">
            <th className="py-2 pr-4">{t('columns.name')}</th>
            <th className="py-2 pr-4">{t('columns.slug')}</th>
            <th className="py-2 pr-4">{t('columns.category')}</th>
            <th className="py-2 pr-4">{t('columns.status')}</th>
            <th className="py-2 pr-4">{t('columns.updated')}</th>
            <th className="py-2">{t('columns.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {templates.map((tmpl) => (
            <tr key={tmpl.id} className="border-b hover:bg-gray-50">
              <td className="py-2 pr-4 font-medium">{tmpl.name}</td>
              <td className="py-2 pr-4 font-mono text-xs text-gray-500">{tmpl.slug}</td>
              <td className="py-2 pr-4 text-xs">{tmpl.category ?? '—'}</td>
              <td className="py-2 pr-4">
                <Tag
                  value={tmpl.isPublished ? t('published') : t('draft')}
                  severity={tmpl.isPublished ? 'success' : 'warning'}
                  rounded
                  icon={tmpl.isPublished ? 'pi pi-check-circle' : undefined}
                  className="px-2"
                />
              </td>
              <td className="py-2 pr-4 text-xs text-gray-500">
                {new Date(tmpl.createdAt).toLocaleDateString()}
              </td>
              <td className="py-2">
                <div className="flex items-center gap-2">
                  <Link href={`/reports/designer/${tmpl.id}`}>
                    <Button
                      label={t('edit')}
                      icon="pi pi-file-edit"
                      size="small"
                    />
                  </Link>
                  {tmpl.isPublished && (
                    <div className="scale-90 origin-left">
                      <ReportButton
                        templateId={tmpl.id}
                        label={t('generate')}
                        onGenerated={(url) => window.open(url, '_blank')}
                      />
                    </div>
                  )}
                  <Button
                    icon="pi pi-trash"
                    size="small"
                    severity="danger"
                    text
                    loading={deletingId === tmpl.id}
                    onClick={() => handleDelete(tmpl)}
                    title="Eliminar plantilla"
                  />
                </div>
              </td>
            </tr>
          ))}
          {templates.length === 0 && (
            <tr>
              <td colSpan={6} className="text-muted-foreground py-8 text-center text-sm">
                {t('empty')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
