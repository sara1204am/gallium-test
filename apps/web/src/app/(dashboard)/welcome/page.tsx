import { WelcomeWizard } from './welcome-wizard';

export default function WelcomePage() {
  return (
    <main style={styles.page}>
      <WelcomeWizard />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' },
};
