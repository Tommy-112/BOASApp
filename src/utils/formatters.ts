// Date and text formatters

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

export function maskPHI(text?: string | null, isMasked?: boolean): string {
  if (!text) return '-';
  if (!isMasked) return text;
  return String(text)
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part)) return part;
      if (part.length <= 1) return '•';
      return part.charAt(0) + '•'.repeat(Math.min(part.length - 1, 6));
    })
    .join('');
}

export function maskPhone(phone?: string | null, isMasked?: boolean): string {
  if (!phone) return '-';
  if (!isMasked) return phone;
  const clean = String(phone).trim();
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 3)}••••••${clean.slice(-2)}`;
}

export function maskEmail(email?: string | null, isMasked?: boolean): string {
  if (!email) return '-';
  if (!isMasked) return email;
  const str = String(email).trim();
  const [user, domain] = str.split('@');
  if (!domain) return maskPHI(str, true);
  const maskedUser = user.length <= 1 ? '•' : `${user.charAt(0)}••••`;
  const domainParts = domain.split('.');
  const ext = domainParts.length > 1 ? `.${domainParts.pop()}` : '';
  const host = domainParts.join('.');
  const maskedHost = host.length <= 1 ? '•' : `${host.charAt(0)}•••`;
  return `${maskedUser}@${maskedHost}${ext}`;
}
