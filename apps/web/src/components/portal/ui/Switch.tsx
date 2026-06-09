// Switch — 40×22 toggle (`.switch` + `.track`, spec §3.4). Standard controlled
// checkbox semantics under the hood.
import { forwardRef } from 'react';

export type SwitchProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { className = '', ...rest },
  ref,
) {
  return (
    <label className={`switch ${className}`.trim()}>
      <input ref={ref} type="checkbox" {...rest} />
      <span className="track" />
    </label>
  );
});
