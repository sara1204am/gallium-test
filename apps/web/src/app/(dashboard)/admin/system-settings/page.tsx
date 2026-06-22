import { redirect } from 'next/navigation';

export default function SystemSettingsRoot(): never {
  redirect('/admin/system-settings/appearance');
}
