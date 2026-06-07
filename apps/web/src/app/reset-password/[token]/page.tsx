import { AuthScreen } from '@/app/_auth/AuthScreen';
import { ResetForm } from './reset-form';

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // Back link + step indicator are rendered inside ResetForm so they can hide
  // on the success phase (matching the prototype).
  return (
    <AuthScreen>
      <ResetForm token={token} />
    </AuthScreen>
  );
}
