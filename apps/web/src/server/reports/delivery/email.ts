import { emailQueue } from '@/server/queues/email.queue';
import { storage } from '@/server/storage/storage';

export interface ReportEmailOptions {
  to: string;
  subject: string;
  templateName: string;
  filePath: string;
  recipientName?: string;
}

export async function sendReportEmail(opts: ReportEmailOptions): Promise<void> {
  const presignedUrl = await storage.presign(opts.filePath, 'get', 86400);

  const html = `
    <p>Hola${opts.recipientName ? ` ${opts.recipientName}` : ''},</p>
    <p>Tu reporte <strong>${opts.templateName}</strong> está listo.</p>
    <p><a href="${presignedUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:4px">
      Descargar reporte (válido 24 h)
    </a></p>
  `.trim();

  const text = `Tu reporte ${opts.templateName} está listo. Descárgalo en: ${presignedUrl}`;

  await emailQueue.add('report-delivery', {
    to: opts.to,
    subject: opts.subject,
    text,
    html,
  });
}
