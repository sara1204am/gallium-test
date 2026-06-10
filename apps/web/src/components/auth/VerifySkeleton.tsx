interface VerifySkeletonProps {
  title: string;
  subtitle: string;
  busyLabel?: string;
}

/** Reset-password "verifying token" skeleton: spinner + shimmer bars. */
export function VerifySkeleton({ title, subtitle, busyLabel }: VerifySkeletonProps) {
  return (
    <div className="skel-verify" role="status" aria-busy="true" aria-label={busyLabel ?? title}>
      <div className="verify-spinner" />
      <div style={{ textAlign: 'center' }}>
        <div className="auth-title" style={{ fontSize: 20 }}>
          {title}
        </div>
        <p className="auth-subtitle">{subtitle}</p>
      </div>
      <div className="skel" style={{ height: 46, marginTop: 8 }} />
      <div className="skel" style={{ height: 46 }} />
      <div className="skel" style={{ height: 48, borderRadius: 12 }} />
    </div>
  );
}
