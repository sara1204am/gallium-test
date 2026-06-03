import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('index.metaTitle') };
}

export default async function AdminIndexPage() {
  const cookieStore = await cookies();
  if (!cookieStore.get('zn45_token')) {
    redirect('/login?next=/admin');
  }

  const t = await getTranslations('adminPages');
  const tInt = await getTranslations('integrations.admin');

  const ADMIN_SECTIONS = [
    { href: '/admin/users', icon: 'pi pi-user', label: t('index.sections.users.label'), description: t('index.sections.users.description') },
    { href: '/admin/alerts', icon: 'pi pi-bell', label: t('index.sections.alerts.label'), description: t('index.sections.alerts.description') },
    { href: '/admin/consent', icon: 'pi pi-check-circle', label: t('index.sections.consent.label'), description: t('index.sections.consent.description') },
    { href: '/admin/import', icon: 'pi pi-upload', label: t('index.sections.import.label'), description: t('index.sections.import.description') },
    { href: '/admin/logs', icon: 'pi pi-list', label: t('index.sections.logs.label'), description: t('index.sections.logs.description') },
    { href: '/admin/anonymizer', icon: 'pi pi-lock', label: t('index.sections.anonymizer.label'), description: t('index.sections.anonymizer.description') },
    { href: '/admin/retention', icon: 'pi pi-clock', label: t('index.sections.retention.label'), description: t('index.sections.retention.description') },
    { href: '/admin/queues', icon: 'pi pi-server', label: t('index.sections.queues.label'), description: t('index.sections.queues.description') },
    { href: '/admin/form-engine', icon: 'pi pi-file-edit', label: t('index.sections.formEngine.label'), description: t('index.sections.formEngine.description') },
    { href: '/admin/forge', icon: 'pi pi-wrench', label: t('index.sections.forge.label'), description: t('index.sections.forge.description') },
    { href: '/admin/schema-studio', icon: 'pi pi-database', label: t('index.sections.schemaStudio.label'), description: t('index.sections.schemaStudio.description') },
    { href: '/admin/marketplace', icon: 'pi pi-shopping-bag', label: t('index.sections.marketplace.label'), description: t('index.sections.marketplace.description') },
    { href: '/admin/offices', icon: 'pi pi-building', label: t('index.sections.offices.label'), description: t('index.sections.offices.description') },
    { href: '/admin/system-settings', icon: 'pi pi-sliders-h', label: t('index.sections.systemSettings.label'), description: t('index.sections.systemSettings.description') },
    { href: '/admin/standalone-forms', icon: 'pi pi-link', label: tInt('standaloneForms.label'), description: tInt('standaloneForms.description') },
    { href: '/admin/roles', icon: 'pi pi-shield', label: t('index.sections.roles.label'), description: t('index.sections.roles.description') },
    { href: '/admin/ai-settings', icon: 'pi pi-sliders-h', label: t('index.sections.aiSettings.label'), description: t('index.sections.aiSettings.description') },
    // Phase 5 of the Translation Manager rebuild will move these literals to
    // `translationManager.index.label/description` keys; until then we hard-
    // code them so the admin grid stays functional without an i18n round-trip.
    { href: '/admin/translations', icon: 'pi pi-globe', label: 'Translation Manager', description: 'Manage UI translations centrally' },
    { href: '/admin/bug-reports', icon: 'pi pi-bug', label: t('index.sections.bugReports.label'), description: t('index.sections.bugReports.description') },
  ];

  return (
    <div className="px-5 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-gray-900">{t('index.title')}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {t('index.subtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ADMIN_SECTIONS.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:shadow-md hover:border-blue-300 transition-all no-underline group"
          >
            <div className="w-9 h-9 rounded-lg bg-blue-50 group-hover:bg-blue-100 flex items-center justify-center shrink-0 transition-colors">
              <i className={`${section.icon} text-blue-600 text-base`} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 group-hover:text-blue-700 transition-colors">
                {section.label}
              </p>
              <p className="text-xs text-gray-400 mt-0.5 leading-snug">{section.description}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
