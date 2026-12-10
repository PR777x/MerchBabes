'use client';
import { useFormStatus } from 'react-dom';

/** Disables itself while the form is submitting, so a double click can't fire twice. `formAction` sends this button's press to a different action. */
export function SubmitButton({ children, pendingText = 'Working…', className = 'btn', formAction }: { children: React.ReactNode; pendingText?: string; className?: string; formAction?: (form: FormData) => void | Promise<void> }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending} aria-busy={pending} formAction={formAction}>{pending ? pendingText : children}</button>;
}
