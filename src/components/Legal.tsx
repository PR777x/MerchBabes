/*
 * The Terms, Privacy and House rules pages are a starting template written for a small US marketplace.
 * They are not legal advice. Have a lawyer review them before taking real payments.
 */
export const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_NAME || 'MerchBabes';
export const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'the email listed on this site';
export const STATE = process.env.NEXT_PUBLIC_GOVERNING_STATE || 'Pennsylvania';
export const UPDATED = 'December 14, 2026';

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="wrap page legal" style={{ maxWidth: 760 }}>
      <h1>{title}</h1>
      <p className="faint" style={{ margin: 0 }}>Last updated {UPDATED}</p>
      {children}
    </article>
  );
}
