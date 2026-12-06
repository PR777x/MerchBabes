'use client';
import { useFormStatus } from 'react-dom';

/** Disables itself while the form is submitting, so a double click can't fire twice. */
export function SubmitButton({ children, pendingText = 'Working…', className = 'btn' }: { children: React.ReactNode; pendingText?: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending} aria-busy={pending}>{pending ? pendingText : children}</button>;
}
