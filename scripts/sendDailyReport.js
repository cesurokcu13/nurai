import fs from 'fs';
import path from 'path';
import WebSocket from 'ws';
import nodemailer from 'nodemailer';
import { makeLedger, sendOnce } from './reportLedger.js';

// Ensure native or ws WebSocket is available on globalThis
globalThis.WebSocket ??= WebSocket;

const { createClient } = await import('@supabase/supabase-js');

// Auto-load .env file if present
try {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const envFile = fs.readFileSync(envPath, 'utf8');
    envFile.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.length > 0 && value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        }
        if (!process.env[key]) process.env[key] = value.trim();
      }
    });
  }
} catch (e) {}

// Environment variables
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
const mode = process.env.REPORT_MODE || 'preview';
if (!['preview', 'manual', 'automatic', 'canary'].includes(mode)) throw new Error('Geçersiz rapor modu.');
const recipientEmails = [...new Set(
  ((mode === 'canary' ? process.env.TEST_REPORT_RECIPIENT : process.env.RECIPIENT_EMAIL) || '')
    .split(',').map((email) => email.trim()).filter(Boolean)
)];

const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Hata: VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY çevre değişkenleri tanımlanmalıdır.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Turkish Letter Palettes for Anonymous User Identity (Unique Initial Letters)
const LETTER_PALETTES = [
  { letter: 'A', name: 'Akuamarin Deniz', hex: '#14B8A6', bg: '#0d9488', text: '#ccfbf1', border: '#14b8a6' },
  { letter: 'B', name: 'Büyük Deniz', hex: '#0284C7', bg: '#0369a1', text: '#e0f2fe', border: '#0284c7' },
  { letter: 'C', name: 'Cevher Mavi', hex: '#2563EB', bg: '#1d4ed8', text: '#dbeafe', border: '#2563eb' },
  { letter: 'Ç', name: 'Çağlayan Işık', hex: '#06B6D4', bg: '#0891b2', text: '#cffafe', border: '#06b6d4' },
  { letter: 'D', name: 'Deniz Mavisi', hex: '#3B82F6', bg: '#2563eb', text: '#dbeafe', border: '#3b82f6' },
  { letter: 'E', name: 'Erguvan Mor', hex: '#A855F7', bg: '#9333ea', text: '#f3e8ff', border: '#a855f7' },
  { letter: 'F', name: 'Firuze Yeşil', hex: '#10B981', bg: '#059669', text: '#d1fae5', border: '#10b981' },
  { letter: 'G', name: 'Gümüş Beyaz', hex: '#94A3B8', bg: '#64748b', text: '#f8fafc', border: '#94a3b8' },
  { letter: 'H', name: 'Hazar Mavisi', hex: '#0284C7', bg: '#0284c7', text: '#e0f2fe', border: '#38bdf8' },
  { letter: 'I', name: 'Işık Sarı', hex: '#EAB308', bg: '#ca8a04', text: '#fef9c3', border: '#eab308' },
  { letter: 'İ', name: 'İnci Beyaz', hex: '#CBD5E1', bg: '#475569', text: '#ffffff', border: '#cbd5e1' },
  { letter: 'K', name: 'Kehribar Sarı', hex: '#F59E0B', bg: '#d97706', text: '#fef3c7', border: '#f59e0b' },
  { letter: 'L', name: 'Lapis Lacivert', hex: '#6366F1', bg: '#4f46e5', text: '#e0e7ff', border: '#6366f1' },
  { letter: 'M', name: 'Mercan Turuncu', hex: '#F97316', bg: '#ea580c', text: '#ffedd5', border: '#f97316' },
  { letter: 'N', name: 'Nurlu Yeşil', hex: '#22C55E', bg: '#16a34a', text: '#dcfce7', border: '#22c55e' },
  { letter: 'O', name: 'Okyanus Mavi', hex: '#0284C7', bg: '#0369a1', text: '#e0f2fe', border: '#0284c7' },
  { letter: 'Ö', name: 'Özlü Yeşil', hex: '#16A34A', bg: '#15803d', text: '#dcfce7', border: '#16a34a' },
  { letter: 'P', name: 'Parlak Pembe', hex: '#EC4899', bg: '#db2777', text: '#fce7f3', border: '#ec4899' },
  { letter: 'R', name: 'Ruşen Sarı', hex: '#EAB308', bg: '#d97706', text: '#fef3c7', border: '#eab308' },
  { letter: 'S', name: 'Safir Mavi', hex: '#3B82F6', bg: '#2563eb', text: '#dbeafe', border: '#3b82f6' },
  { letter: 'Ş', name: 'Şeffaf Turkuaz', hex: '#06B6D4', bg: '#0891b2', text: '#cffafe', border: '#06b6d4' },
  { letter: 'T', name: 'Turkuaz Işık', hex: '#06B6D4', bg: '#0e7490', text: '#cffafe', border: '#06b6d4' },
  { letter: 'U', name: 'Ufuk Mavisi', hex: '#0284C7', bg: '#0369a1', text: '#e0f2fe', border: '#0284c7' },
  { letter: 'Ü', name: 'Ürgüp Sarısı', hex: '#F59E0B', bg: '#d97706', text: '#fef3c7', border: '#f59e0b' },
  { letter: 'V', name: 'Vefalı Erguvan', hex: '#8B5CF6', bg: '#7c3aed', text: '#ede9fe', border: '#8b5cf6' },
  { letter: 'Y', name: 'Yakut Kırmızı', hex: '#EF4444', bg: '#dc2626', text: '#fee2e2', border: '#ef4444' },
  { letter: 'Z', name: 'Zümrüt Yeşil', hex: '#10B981', bg: '#059669', text: '#d1fae5', border: '#10b981' },
];

function sanitizeToLettersOnly(text = '') {
  return text.replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ\s]/g, '').trim();
}

function getInitialLetter(nickname = '') {
  const clean = sanitizeToLettersOnly(nickname);
  if (!clean) return 'A';
  return clean.charAt(0).toUpperCase();
}

function getBadgeStyleForLetter(letter = 'A') {
  const matched = LETTER_PALETTES.find((p) => p.letter === letter.toUpperCase());
  if (matched) return matched;
  return {
    letter,
    hex: '#10B981',
    bg: '#059669',
    text: '#ffffff',
    border: '#10b981'
  };
}

function buildUniqueLetterMap(profiles = []) {
  const userLetterMap = {};
  const usedLetters = new Set();

  profiles.forEach((profile) => {
    const rawLetter = getInitialLetter(profile.color_nickname);
    if (!usedLetters.has(rawLetter)) {
      usedLetters.add(rawLetter);
      userLetterMap[profile.id] = rawLetter;
    } else {
      const available = LETTER_PALETTES.find((p) => !usedLetters.has(p.letter));
      const chosenLetter = available ? available.letter : rawLetter;
      usedLetters.add(chosenLetter);
      userLetterMap[profile.id] = chosenLetter;
    }
  });

  return userLetterMap;
}

// Timezone safe Turkey date helpers
function getTurkeyDateStr(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(date);
}

function getDaysAgoDateStr(baseDateStr, daysAgo = 0) {
  const d = new Date(baseDateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().split('T')[0];
}

function getTurkishDayName(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return days[d.getUTCDay()];
}

async function runDailyReport() {
  console.log('=== Risale-i Nur Okuma Halkası Günlük Raporu Hazırlanıyor ===');

  const targetDateArg = process.argv[2] || process.env.TARGET_DATE;
  const todayStr = targetDateArg || getTurkeyDateStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayStr) || Number.isNaN(Date.parse(`${todayStr}T12:00:00Z`))) {
    throw new Error('Geçersiz rapor tarihi; YYYY-MM-DD bekleniyor.');
  }
  const last7DaysStr = getDaysAgoDateStr(todayStr, 6);
  console.log(`Rapor Tarihi (TSİ): ${todayStr}`);
  console.log(`Haftalık Pencere (Son 7 Gün): ${last7DaysStr} - ${todayStr}`);

  // 1. Fetch all profiles to establish guaranteed unique letter mapping
  const { data: allProfiles, error: profileErr } = await supabase
    .from('profiles')
    .select('id, color_nickname, badge_color');

  if (profileErr) {
    console.error('Profiller çekilirken hata:', profileErr);
    process.exit(1);
  }

  const uniqueLetterMap = buildUniqueLetterMap(allProfiles || []);

  // 2. Fetch today's logs (descending by page_count)
  const { data: todayLogs, error: todayErr } = await supabase
    .from('reading_logs')
    .select('id, user_id, log_date, page_count')
    .eq('log_date', todayStr)
    .order('page_count', { ascending: false });

  if (todayErr) {
    console.error('Bugünün okuma kayıtları çekilirken hata:', todayErr);
    process.exit(1);
  }

  // 3. Fetch weekly logs (last 7 days inclusive up to todayStr)
  const { data: weeklyLogs, error: weeklyErr } = await supabase
    .from('reading_logs')
    .select('log_date, page_count')
    .gte('log_date', last7DaysStr)
    .lte('log_date', todayStr);

  if (weeklyErr) {
    console.error('7 günlük grafik için okuma kayıtları çekilirken hata:', weeklyErr);
    process.exit(1);
  }

  // --- TODAY'S STATS ---
  const activeTodayCount = todayLogs ? todayLogs.length : 0;
  const todayTotalPages = todayLogs ? todayLogs.reduce((acc, l) => acc + l.page_count, 0) : 0;
  // --- LAST 7 DAYS TREND CHART DATA ---
  const last7DaysArray = [];
  for (let i = 6; i >= 0; i--) {
    const dStr = getDaysAgoDateStr(todayStr, i);
    const dayName = getTurkishDayName(dStr);
    const dayDisplay = `${parseInt(dStr.split('-')[2], 10)}/${parseInt(dStr.split('-')[1], 10)} ${dayName}`;
    last7DaysArray.push({
      dateStr: dStr,
      displayLabel: dayDisplay,
      totalPages: 0
    });
  }

  (weeklyLogs || []).forEach((log) => {
    const item = last7DaysArray.find((d) => d.dateStr === log.log_date);
    if (item) {
      item.totalPages += log.page_count;
    }
  });

  const trendMaxPage = Math.max(...last7DaysArray.map((d) => d.totalPages), 50);

  // Badge component generator (ONLY shows single letter)
  const renderBadge = (userId) => {
    const letter = uniqueLetterMap[userId] || 'A';
    const style = getBadgeStyleForLetter(letter);
    return `
      <span style="display:inline-block; width:32px; height:32px; line-height:32px; border-radius:50%; text-align:center; font-weight:800; font-size:14px; background-color:${style.bg}; color:${style.text}; border:1px solid ${style.border}; box-shadow:0 1px 3px rgba(0,0,0,0.3);">
        ${letter}
      </span>
    `;
  };

  const renderTrendChart = () => {
    const columnsHtml = last7DaysArray.map((item) => {
      const heightPercent = trendMaxPage > 0 ? Math.max(Math.round((item.totalPages / trendMaxPage) * 100), item.totalPages > 0 ? 14 : 4) : 4;
      const isToday = item.dateStr === todayStr;
      const barColor = isToday ? '#10b981' : '#3b82f6';
      const labelColor = isToday ? '#10b981' : '#94a3b8';

      return `
        <td style="vertical-align: bottom; text-align: center; padding: 0 4px; width: 14.28%;">
          <div style="font-size: 11px; font-weight: bold; color: ${isToday ? '#10b981' : '#f8fafc'}; margin-bottom: 4px;">
            ${item.totalPages > 0 ? item.totalPages : '-'}
          </div>
          <div style="height: 105px; display: flex; align-items: flex-end; justify-content: center; background-color: #0f172a; border-radius: 6px; border: 1px solid #334155; padding-top: 4px;">
            <div style="width: 72%; height: ${heightPercent}%; background: ${barColor}; border-radius: 4px 4px 0 0; margin: 0 auto; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>
          </div>
          <div style="font-size: 10px; color: ${labelColor}; font-weight: ${isToday ? 'bold' : 'normal'}; margin-top: 6px; white-space: nowrap;">
            ${item.displayLabel}
          </div>
        </td>
      `;
    }).join('');

    return `
      <div style="background-color: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 16px; margin-bottom: 24px;">
        <div style="font-size: 12px; font-weight: bold; color: #94a3b8; text-transform: uppercase; margin-bottom: 14px; letter-spacing: 0.5px;">
          📈 Son 7 Günün Günlük Okuma Toplamları
        </div>
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
          <tr>
            ${columnsHtml}
          </tr>
        </table>
      </div>
    `;
  };

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="tr">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Risale-i Nur Günlük Okuma Raporu</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #090d16; color: #f8fafc; margin: 0; padding: 20px; }
        .container { max-width: 680px; margin: 0 auto; background-color: #131d2e; border-radius: 18px; border: 1px solid #334155; padding: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
        .header { text-align: center; border-bottom: 1px solid #334155; padding-bottom: 18px; margin-bottom: 22px; }
        .header h1 { color: #10b981; font-size: 24px; margin: 0; font-weight: 800; letter-spacing: -0.5px; }
        .header p { color: #94a3b8; font-size: 13px; margin-top: 6px; }
        .section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; margin-top: 24px; border-left: 4px solid #10b981; padding-left: 10px; }
        .section-title { font-size: 15px; font-weight: 700; color: #ffffff; }
        .section-badge { font-size: 11px; padding: 3px 8px; border-radius: 8px; background: #1e293b; color: #94a3b8; border: 1px solid #334155; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 22px; text-align: left; font-size: 13px; background: #182337; border-radius: 12px; overflow: hidden; border: 1px solid #2e3d55; }
        th { background-color: #0b1120; color: #94a3b8; padding: 11px 12px; border-bottom: 1px solid #334155; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px; font-weight: 700; }
        td { padding: 11px 12px; border-bottom: 1px solid #283548; color: #e2e8f0; vertical-align: middle; }
        tr:last-child td { border-bottom: none; }
        .rank-gold { color: #f59e0b; font-weight: 800; font-size: 13px; }
        .rank-silver { color: #cbd5e1; font-weight: 800; font-size: 13px; }
        .rank-bronze { color: #d97706; font-weight: 800; font-size: 13px; }
      </style>
    </head>
    <body>
      <div class="container">
        
        <!-- Header -->
        <div class="header">
          <h1>📖 Risale-i Nur Okuma Halkası</h1>
          <p>Günlük Okuma Raporu (${todayStr})</p>
        </div>

        ${renderTrendChart()}

        <div class="section-header">
          <div class="section-title">📅 Günlük Okuma Listesi</div>
          <span class="section-badge">${activeTodayCount} Katılımcı</span>
        </div>

        ${activeTodayCount === 0 ? `
          <div style="padding: 20px; text-align: center; background-color: #0f172a; border-radius: 12px; border: 1px solid #334155; color: #94a3b8; font-size: 13px; margin-bottom: 22px;">
            Bugün henüz okuma kaydı girilmedi.
          </div>
        ` : `
          <table>
            <thead>
              <tr>
                <th style="width: 70px;">Sıra</th>
                <th style="width: 120px;">Takma Harf</th>
                <th style="text-align: right;">Okunan Sayfa</th>
                <th style="text-align: right;">Grup Payı</th>
              </tr>
            </thead>
            <tbody>
              ${todayLogs.map((log, index) => {
                const rankText = index === 0 ? '<span class="rank-gold">🥇 1.</span>' : index === 1 ? '<span class="rank-silver">🥈 2.</span>' : index === 2 ? '<span class="rank-bronze">🥉 3.</span>' : `<span style="color:#94a3b8;">${index + 1}.</span>`;
                const sharePercent = todayTotalPages > 0 ? ((log.page_count / todayTotalPages) * 100).toFixed(1) : 0;
                return `
                  <tr>
                    <td>${rankText}</td>
                    <td>${renderBadge(log.user_id)}</td>
                    <td style="text-align: right; font-weight: 800; color: #10b981; font-size: 14px;">
                      ${log.page_count} sayfa
                    </td>
                    <td style="text-align: right; color: #94a3b8; font-size: 12px;">
                      %${sharePercent}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `}

      </div>
    </body>
    </html>
  `;

  // Write preview HTML to disk so it can be viewed locally or verified
  try {
    const previewDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(previewDir)) {
      fs.mkdirSync(previewDir, { recursive: true });
    }
    const previewPath = path.join(previewDir, 'preview-daily-report.html');
    const datedPreviewPath = path.join(previewDir, `preview-daily-report-${todayStr}.html`);
    fs.writeFileSync(previewPath, htmlContent, 'utf8');
    fs.writeFileSync(datedPreviewPath, htmlContent, 'utf8');
    console.log(`HTML Önizleme Dosyası Oluşturuldu: ${datedPreviewPath}`);
  } catch (err) {
    console.warn('Önizleme dosyası yazılırken uyarı:', err.message);
  }

  // Production jobs must fail instead of silently reporting success without sending.
  if (mode !== 'preview' && (!smtpUser || !smtpPass)) {
    throw new Error('SMTP_USER veya SMTP_PASS eksik; rapor gönderilmedi.');
  }

  // Send Email if SMTP credentials provided
  if (mode !== 'preview') {
    if (mode === 'canary' && (recipientEmails.length !== 1 || !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(recipientEmails[0]))) {
      throw new Error('Canary modu tam olarak bir geçerli test adresi gerektirir.');
    }
    if (recipientEmails.length === 0) {
      throw new Error('E-posta gönderimi için RECIPIENT_EMAIL tanımlanmalıdır.');
    }

    console.log(`\nE-posta gönderiliyor (${recipientEmails.length} gizli alıcı)...`);

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass
      }
    });

    const mailOptions = {
      from: `"Risale-i Nur Okuma Halkası" <${smtpUser}>`,
      bcc: recipientEmails,
      subject: `${mode === 'canary' ? '[TEST] ' : ''}📖 Günlük Okuma Raporu - ${todayStr} (${todayTotalPages} Sayfa)`,
      html: htmlContent
    };

    const result = await sendOnce({
      date: todayStr, automatic: mode === 'automatic' || mode === 'canary',
      ledger: makeLedger({
        apiUrl: process.env.GITHUB_API_URL, repo: process.env.GITHUB_REPOSITORY,
        token: process.env.REPORT_LEDGER_TOKEN,
        run: process.env.GITHUB_RUN_ID + ':' + process.env.GITHUB_RUN_ATTEMPT,
        namespace: mode === 'canary' ? 'canary' : 'production'
      }),
      send: () => transporter.sendMail(mailOptions),
      expected: recipientEmails.length
    });
    if (result.skipped) {
      console.log('Bu tarih için SMTP kabulü zaten kaydedilmiş; yeniden gönderilmedi.');
    } else {
      console.log(`SMTP gönderim sonucu: ${result.accepted}/${recipientEmails.length} alıcı kabul edildi.`);
    }
  } else {
    console.log('\nBilgi: önizleme modunda SMTP bağlantısı kurulmadı.');
    console.log('E-posta HTML önizlemesi hazırlandı.');
  }

  console.log('=== Rapor İşlemi Başarıyla Tamamlandı ===\n');
}

runDailyReport().catch((err) => {
  console.error('Rapor çalıştırma hatası:', err);
  process.exit(1);
});
