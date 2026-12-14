/**
 * Branded HTML email: dark ticket-stub look matching the site (ink background, ember accents, Bebas-style headline).
 * Table layout and inline styles so it holds up in Gmail, Outlook and Apple Mail. Bebas Neue loads where the
 * mail app allows web fonts (Apple Mail, iOS); elsewhere it falls back to Impact / Arial Narrow.
 */
const C = { ink: '#0c0c0c', card: '#161616', line: '#2a2a2a', fg: '#f2f2f0', dim: '#b4b4b1', faint: '#8d8d8a', ember: '#f27d26' };
const DISPLAY = `'Bebas Neue', Impact, 'Arial Narrow Bold', 'Arial Narrow', Arial, sans-serif`;
const BODY = `Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const MONO = `'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const para = (s: string) => esc(s).replace(/\n{2,}/g, '</p><p style="margin:0 0 14px">').replace(/\n/g, '<br>');

/** The small label above the headline, picked from where the email links to. */
export function kickerFor(path: string) {
  if (path.startsWith('/orders')) return 'Deal update';
  if (path.startsWith('/wants')) return 'Fan want';
  if (path.startsWith('/drops')) return 'Hero drop';
  if (path.startsWith('/shows') || path.startsWith('/tonight')) return 'Show night';
  if (path.startsWith('/me') || path.startsWith('/u/')) return 'Your pass';
  if (path.startsWith('/admin')) return 'Admin';
  return 'MerchBabes';
}

export type EmailItem = { title: string; body?: string; url: string };

export function emailHtml(o: { site: string; kicker: string; title: string; body: string; cta?: string; url?: string; items?: EmailItem[]; footer: string; footerLink?: { text: string; url: string }; unsub?: string }) {
  const site = o.site.replace(/\/$/, '');
  const preheader = esc(o.body.replace(/\s+/g, ' ').slice(0, 120));
  const button = o.cta && o.url ? `
          <tr><td class="pad" style="padding:6px 28px 30px">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td bgcolor="${C.ember}" style="background:${C.ember};box-shadow:4px 4px 0 #000">
                <a href="${esc(o.url)}" style="display:inline-block;padding:14px 22px;font-family:${MONO};font-size:13px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#111;text-decoration:none">${esc(o.cta)} &rarr;</a>
              </td></tr></table>
          </td></tr>` : '';
  const items = o.items?.length ? `
          <tr><td class="pad" style="padding:0 28px 24px">
            ${o.items.map((it) => `
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-left:3px solid ${C.ember};background:${C.ink};margin:0 0 10px">
              <tr><td style="padding:12px 14px">
                <a href="${esc(it.url)}" style="font-family:${BODY};font-size:15px;font-weight:700;color:${C.fg};text-decoration:none">${esc(it.title)}</a>
                ${it.body ? `<div style="font-family:${BODY};font-size:14px;line-height:1.45;color:${C.dim};margin-top:4px">${esc(it.body)}</div>` : ''}
              </td></tr></table>`).join('')}
          </td></tr>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${esc(o.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;700&family=JetBrains+Mono:wght@700&display=swap" rel="stylesheet">
<style>:root{color-scheme:dark}body{margin:0;padding:0;background:${C.ink}}a{color:${C.ember}}@media (max-width:520px){.wrap{width:100%!important}.pad{padding-left:20px!important;padding-right:20px!important}.h1{font-size:38px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${C.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.ink}" style="background:${C.ink}">
  <tr><td align="center" style="padding:28px 12px">
    <table role="presentation" class="wrap" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:560px">
      <tr><td style="padding:0 4px 18px">
        <a href="${site}" style="text-decoration:none;font-family:${DISPLAY};font-size:30px;letter-spacing:1px;color:${C.fg}"><span style="color:${C.ember}">&#9670;</span> MERCHBABES</a>
      </td></tr>
      <tr><td bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.line};border-top:4px solid ${C.ember}">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td class="pad" style="padding:26px 28px 6px;font-family:${MONO};font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${C.ember}">${esc(o.kicker)}</td></tr>
          <tr><td class="pad h1" style="padding:0 28px 14px;font-family:${DISPLAY};font-size:44px;line-height:1;letter-spacing:.5px;text-transform:uppercase;color:${C.fg}">${esc(o.title)}</td></tr>
          <tr><td class="pad" style="padding:0 28px 18px;font-family:${BODY};font-size:16px;line-height:1.55;color:${C.dim}"><p style="margin:0 0 14px">${para(o.body)}</p></td></tr>
          ${items}${button}
        </table>
      </td></tr>
      <tr><td style="padding:16px 4px 0;font-family:${MONO};font-size:11px;letter-spacing:1px;line-height:1.7;color:${C.faint}">
        CAN&rsquo;T MAKE THE SHOW? A FAN IN THE PIT CAN.<br>
        <span style="font-family:${BODY};letter-spacing:0;font-size:12px">${esc(o.footer)}${o.footerLink ? ` <a href="${esc(o.footerLink.url)}" style="color:${C.faint};text-decoration:underline">${esc(o.footerLink.text)}</a>` : ''}${o.unsub ? ` · <a href="${esc(o.unsub)}" style="color:${C.faint};text-decoration:underline">Unsubscribe</a>` : ''}</span>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}
