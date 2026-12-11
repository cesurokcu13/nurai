import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';

// Auto-load .env if running locally
try {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const envFile = fs.readFileSync(envPath, 'utf8');
    envFile.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
        if (!process.env[key]) process.env[key] = value.trim();
      }
    });
  }
} catch (e) {}

const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;
const rawBcc = process.env.BCC_EMAILS || '';
const customSubject = process.env.EMAIL_SUBJECT || '📖 Genel Toplam Okuma Sıralama Raporu';

function parseEmails(input) {
  if (!input) return [];
  const tokens = String(input)
    .replace(/[\[\]"'<>]/g, ' ')
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  return Array.from(new Set(tokens));
}

async function main() {
  const reportFile = path.resolve(process.cwd(), 'okuma_raporu_genel_toplam_2026_12_11.html');
  if (!fs.existsSync(reportFile)) {
    console.error('Hata: Rapor dosyası bulunamadı:', reportFile);
    process.exit(1);
  }

  const emails = parseEmails(rawBcc);
  if (emails.length === 0) {
    console.error('Hata: Geçerli alıcı e-posta adresi bulunamadı (BCC_EMAILS boş).');
    process.exit(1);
  }

  if (!smtpUser || !smtpPass) {
    console.error('Hata: SMTP_USER ve SMTP_PASS tanımlanmalıdır.');
    process.exit(1);
  }

  const reportHtml = fs.readFileSync(reportFile, 'utf8');

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass
    }
  });

  console.log(`Toplam ${emails.length} alıcıya BCC ile gönderiliyor...`);

  const info = await transporter.sendMail({
    from: `"Risale-i Nur Okuma Halkası" <${smtpUser}>`,
    to: smtpUser,
    bcc: emails,
    subject: customSubject,
    html: reportHtml,
    attachments: [
      {
        filename: 'okuma_raporu_genel_toplam.html',
        content: reportHtml,
        contentType: 'text/html; charset=utf-8'
      }
    ]
  });

  console.log(`✅ E-posta başarıyla gönderildi! Alıcı sayısı: ${emails.length} | Message ID: ${info.messageId}`);
}

main().catch((err) => {
  console.error('Gönderim hatası:', err);
  process.exit(1);
});
