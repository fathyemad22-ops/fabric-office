/* ========== الفاتورة كصورة (عشان تتبعت على واتساب) ==========
   السيستم بيرسم الفاتورة بنفسه على canvas (من غير مكتبات برا)،
   وبعدين يبعتها:
   - جوه تطبيق الأندرويد (النسخة الجديدة): التطبيق بيفتح واتساب والصورة جاهزة
   - على الموبايل من المتصفح: قايمة المشاركة بتاعة الموبايل (تختار واتساب)
   - على الكمبيوتر: الصورة بتتحمّل وشات واتساب بيتفتح، وانت تسحب الصورة فيه */

const INV_IMG = { W: 900, PAD: 40, bg: '#ffffff', text: '#2a2522', muted: '#7a716a', line: '#e4dfd8', primary: '#7a2e4a', soft: '#f7f2f4' };

/* ---------- لوجو المحل (img/logo.png) — لو مش موجود بنكتب اسم المحل زي الأول ---------- */
const SHOP_LOGO_SRC = (window.CLIENT && CLIENT.logo) || 'img/logo.png?v=1';
let shopLogoPromise = null;
let SHOP_LOGO = null; // بيتملى قبل الرسم في canvasBlob
function loadShopLogo() {
  if (!shopLogoPromise) {
    shopLogoPromise = new Promise(res => {
      const im = new Image();
      im.onload = () => res(im.naturalWidth ? im : null);
      im.onerror = () => res(null);
      im.src = SHOP_LOGO_SRC;
    });
  }
  return shopLogoPromise;
}
// بيرسم اللوجو بارتفاع h ويرجع عرضه (أو 0 لو مفيش لوجو)
function drawShopLogo(ctx, x, y, h, align = 'right') {
  const im = SHOP_LOGO;
  if (!im) return 0;
  const w = im.naturalWidth * h / im.naturalHeight;
  ctx.drawImage(im, align === 'right' ? x - w : x, y, w, h);
  return w;
}

/* ---------- علامة مائية: اللوجو باهت في قلب الجدول ---------- */
const WATERMARK_TEXT = ''; // لو اتكتب هنا كلام بيظهر مايل بالعرض
function drawWatermark(ctx, x0, y0, x1, y1, font, alpha = 0.3) {
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  ctx.save();
  // اللوجو في قلب الجدول
  if (SHOP_LOGO) {
    const lh = Math.min(h * 0.8, 460);
    const lw = SHOP_LOGO.naturalWidth * lh / SHOP_LOGO.naturalHeight;
    ctx.globalAlpha = alpha;
    ctx.drawImage(SHOP_LOGO, x0 + (w - lw) / 2, y0 + (h - lh) / 2, lw, lh);
  }
  // الاسم مايل من تحت شمال لفوق يمين
  const txt = WATERMARK_TEXT;
  if (txt) {
    const ang = Math.atan2(h, w);
    const diag = Math.hypot(w, h);
    ctx.translate(x0 + w / 2, y0 + h / 2);
    ctx.rotate(-ang);
    let size = 120;
    ctx.font = `700 ${size}px ${font}`;
    const tw = ctx.measureText(txt).width;
    if (tw > diag * 0.8) { size = Math.floor(size * diag * 0.8 / tw); ctx.font = `700 ${size}px ${font}`; }
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = '#7a2e4a';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, 0);
  }
  ctx.restore();
}

function invImgFont() {
  try { return getComputedStyle(document.body).fontFamily || 'Tahoma, sans-serif'; } catch (e) { return 'Tahoma, sans-serif'; }
}

// بيقسم الكلام على سطور عشان ميخرجش برا العرض
function wrapLines(ctx, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  words.forEach(w => {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t;
  });
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

// بيرسم الفاتورة وبيرجع الارتفاع اللي استخدمه
function drawInvoice(ctx, inv) {
  const { W, PAD } = INV_IMG;
  const s = db.settings;
  const cur = s.currency;
  const font = invImgFont();
  const F = (size, bold) => `${bold ? '700' : '400'} ${size}px ${font}`;
  const R = W - PAD; // الحافة اليمين (الكتابة عربي من اليمين)
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';
  let y = PAD;

  const text = (str, x, yy, { size = 20, bold = false, color = INV_IMG.text, align = 'right' } = {}) => {
    ctx.font = F(size, bold); ctx.fillStyle = color; ctx.textAlign = align;
    ctx.fillText(str, x, yy);
  };
  const hr = (yy, color = INV_IMG.line, w = 1) => { ctx.fillStyle = color; ctx.fillRect(PAD, yy, W - 2 * PAD, w); };

  // الرأس: اللوجو (أو اسم المحل) يمين، وبيانات الفاتورة شمال
  const info = [s.phone, s.address].filter(Boolean).join(' — ');
  if (SHOP_LOGO) {
    const LH = 200;
    drawShopLogo(ctx, R, y, LH);
    text('فاتورة بيع', PAD, y + 80, { size: 30, bold: true, align: 'left' });
    text(`رقم ${inv.no} — ${fmtDate(inv.date)}`, PAD, y + 116, { size: 19, color: INV_IMG.muted, align: 'left' });
    if (info) text(info, PAD, y + 148, { size: 17, color: INV_IMG.muted, align: 'left' });
    y += LH + 14;
  } else {
    y += 36;
    text(s.shopName || '', R, y, { size: 34, bold: true, color: INV_IMG.primary });
    text('فاتورة بيع', PAD, y, { size: 28, bold: true, align: 'left' });
    y += 32;
    if (info) text(info, R, y, { size: 18, color: INV_IMG.muted });
    text(`رقم ${inv.no} — ${fmtDate(inv.date)}`, PAD, y, { size: 18, color: INV_IMG.muted, align: 'left' });
    y += 22;
  }
  hr(y, INV_IMG.primary, 3);
  const wmTop = y + 10;
  y += 44;
  text(`العميل: ${partyName('customer', inv.customerId)}`, R, y, { size: 22, bold: true });
  y += 28;

  // الجدول: الصنف | الكمية | السعر | الإجمالي
  const colQty = PAD + 330, colPrice = PAD + 180, colTotal = PAD;
  const nameW = R - colQty - 110;
  ctx.fillStyle = INV_IMG.soft; ctx.fillRect(PAD, y, W - 2 * PAD, 44);
  y += 30;
  text('الصنف', R - 12, y, { size: 18, bold: true });
  text('الكمية', colQty, y, { size: 18, bold: true, align: 'left' });
  text('السعر', colPrice, y, { size: 18, bold: true, align: 'left' });
  text('الإجمالي', colTotal + 12, y, { size: 18, bold: true, align: 'left' });
  y += 14;

  inv.lines.forEach(l => {
    y += 34;
    ctx.font = F(20, true);
    const nameLines = wrapLines(ctx, l.name + gradeTag(l), nameW);
    nameLines.forEach((nl, k) => { text(nl, R - 12, y + k * 26, { size: 20, bold: true }); });
    text(`${fmt(lineMeters(l))} ${l.unit || 'متر'}`, colQty, y, { size: 20, align: 'left' });
    text(fmt(l.price), colPrice, y, { size: 20, align: 'left' });
    text(fmt(lineTotal(l)), colTotal + 12, y, { size: 20, bold: true, align: 'left' });
    y += (nameLines.length - 1) * 26;
    if (l.bolts && l.bolts.length) {
      ctx.font = F(16);
      const det = `${l.bolts.length} توب — أرقامها: ` + l.bolts.map(b => `${b.no} (${fmt(b.length)})`).join('، ');
      wrapLines(ctx, det, R - PAD - 24).forEach(dl => { y += 24; text(dl, R - 12, y, { size: 16, color: INV_IMG.muted }); });
    }
    y += 16;
    hr(y);
  });

  // الإجماليات
  y += 16;
  const boxL = PAD, boxR = PAD + 420;
  const row = (label, value, { bold = false, big = false, color = INV_IMG.text } = {}) => {
    y += big ? 40 : 32;
    text(label, boxR, y, { size: big ? 24 : 19, bold: bold || big, color });
    text(value, boxL, y, { size: big ? 24 : 19, bold: bold || big, color, align: 'left' });
  };
  const m = v => `${fmt(v)} ${cur}`;
  row('المجموع', m(invSubtotal(inv)));
  if (num(inv.discount)) row('الخصم', m(inv.discount));
  if (num(inv.shipping)) row('شحن / مشال', m(inv.shipping));
  y += 12; ctx.fillStyle = INV_IMG.line; ctx.fillRect(boxL, y, boxR - boxL, 1);
  row('الإجمالي', m(inv.total), { big: true, color: INV_IMG.primary });
  row('المدفوع', m(inv.paid));
  const rem = round2(inv.total - inv.paid);
  if (rem > 0) row('الباقي', m(rem), { bold: true });
  if (inv.customerId) row('رصيد حسابك الحالي', m(customerBalance(inv.customerId)), { bold: true });

  drawWatermark(ctx, PAD, wmTop, W - PAD, y + 10, font, 0.18);

  // ملاحظات
  const notes = [inv.note, s.invoiceNote].filter(Boolean);
  if (notes.length) {
    y += 30;
    hr(y);
    notes.forEach(n => {
      ctx.font = F(18);
      wrapLines(ctx, n, W - 2 * PAD).forEach(nl => { y += 30; text(nl, R, y, { size: 18, color: INV_IMG.muted }); });
    });
  }
  return y + PAD;
}

const invoiceImageBlob = inv => canvasBlob(INV_IMG.W, ctx => drawInvoice(ctx, inv));

const blobToBase64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

// بيبعت أي صورة (فاتورة / كشف حساب) على واتساب. لو مينفعش بيرجع false والمرسل يبعت كلام زي الأول
async function shareImageBlob(blob, name, phone, caption) {
  if (!blob) return false;
  // تطبيق الأندرويد (النسخة 1.3 وبعدها)
  if (window.AndroidBridge && AndroidBridge.shareImage) {
    AndroidBridge.shareImage(await blobToBase64(blob), name, waPhone(phone), caption);
    return true;
  }
  // قايمة المشاركة بتاعة الموبايل
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: caption }); return true; }
    catch (e) { if (e && e.name === 'AbortError') return true; }
  }
  // جوه التطبيق القديم مفيش طريقة نبعت بيها صورة
  if (window.AndroidBridge) return false;
  // الكمبيوتر: نحمّل الصورة ونفتح الشات
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('الصورة اتحملت — اسحبها في شات واتساب اللي اتفتح', 'ok');
  openWhatsApp(phone, caption);
  return true;
}

async function shareInvoiceImage(inv, phone) {
  return shareImageBlob(await invoiceImageBlob(inv), `فاتورة-${inv.no}.png`, phone, `فاتورة بيع رقم ${inv.no} — ${db.settings.shopName}`);
}

/* ---------- رسم أي صورة: بنقيس الطول الأول وبعدين نرسم على المقاس ---------- */
async function canvasBlob(width, draw) {
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* مش مهم */ }
  SHOP_LOGO = await loadShopLogo();
  const scale = 2;
  const probe = document.createElement('canvas').getContext('2d');
  probe.canvas.width = width; probe.canvas.height = 10;
  const h = Math.ceil(draw(probe));
  const canvas = document.createElement('canvas');
  canvas.width = width * scale; canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = INV_IMG.bg; ctx.fillRect(0, 0, width, h);
  draw(ctx);
  return new Promise(res => canvas.toBlob(res, 'image/png'));
}
