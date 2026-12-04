/* ========== الفاتورة كصورة (عشان تتبعت على واتساب) ==========
   السيستم بيرسم الفاتورة بنفسه على canvas (من غير مكتبات برا)،
   وبعدين يبعتها:
   - جوه تطبيق الأندرويد (النسخة الجديدة): التطبيق بيفتح واتساب والصورة جاهزة
   - على الموبايل من المتصفح: قايمة المشاركة بتاعة الموبايل (تختار واتساب)
   - على الكمبيوتر: الصورة بتتحمّل وشات واتساب بيتفتح، وانت تسحب الصورة فيه */

const INV_IMG = { W: 900, PAD: 40, bg: '#ffffff', text: '#2a2522', muted: '#7a716a', line: '#e4dfd8', primary: '#7a2e4a', soft: '#f7f2f4' };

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

  // الرأس: اسم المحل يمين، وبيانات الفاتورة شمال
  y += 36;
  text(s.shopName || '', R, y, { size: 34, bold: true, color: INV_IMG.primary });
  text('فاتورة بيع', PAD, y, { size: 28, bold: true, align: 'left' });
  y += 32;
  const info = [s.phone, s.address].filter(Boolean).join(' — ');
  if (info) text(info, R, y, { size: 18, color: INV_IMG.muted });
  text(`رقم ${inv.no} — ${fmtDate(inv.date)}`, PAD, y, { size: 18, color: INV_IMG.muted, align: 'left' });
  y += 22;
  hr(y, INV_IMG.primary, 3);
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
    const nameLines = wrapLines(ctx, l.name, nameW);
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

/* =====================================================
   كشف الحساب كصورة
   لو الحركات كتير بنعرض آخر STMT_MAX_ROWS بس، وقبلها سطر "رصيد سابق"
   ===================================================== */
const STMT_MAX_ROWS = 25;

function drawStatement(ctx, kind, id) {
  const W = 1000, PAD = 40, R = W - PAD;
  const isC = kind === 'customer';
  const p = byId(isC ? db.customers : db.suppliers, id);
  const s = db.settings;
  const cur = s.currency;
  const font = invImgFont();
  const F = (size, bold) => `${bold ? '700' : '400'} ${size}px ${font}`;
  const text = (str, x, yy, { size = 18, bold = false, color = INV_IMG.text, align = 'right' } = {}) => {
    ctx.font = F(size, bold); ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, yy);
  };
  const hr = (yy, color = INV_IMG.line, w = 1) => { ctx.fillStyle = color; ctx.fillRect(PAD, yy, W - 2 * PAD, w); };
  ctx.direction = 'rtl';

  const all = partyStatement(kind, id);
  const shown = all.slice(-STMT_MAX_ROWS);
  const hidden = all.length - shown.length;
  const before = hidden ? all[hidden - 1] : null;
  const bal = isC ? customerBalance(id) : supplierBalance(id);
  const bs = balanceSide(kind, bal);
  const sideTxt = sd => (sd.side ? `${fmt(sd.amount)} ${SIDE_LABEL[sd.side]}` : 'خالص');

  let y = PAD + 36;
  text(s.shopName || '', R, y, { size: 34, bold: true, color: INV_IMG.primary });
  text('كشف حساب', PAD, y, { size: 28, bold: true, align: 'left' });
  y += 32;
  const info = [s.phone, s.address].filter(Boolean).join(' — ');
  if (info) text(info, R, y, { size: 18, color: INV_IMG.muted });
  text(fmtDate(todayISO()), PAD, y, { size: 18, color: INV_IMG.muted, align: 'left' });
  y += 22; hr(y, INV_IMG.primary, 3);
  y += 44;
  text(`${isC ? 'العميل' : 'المورد'}: ${p ? p.name : ''}`, R, y, { size: 22, bold: true });
  y += 26;

  // الأعمدة من اليمين: التاريخ | البيان | مدين | دائن | الرصيد
  const cDate = R - 12, cDesc = R - 140;
  const cDebit = PAD + 440, cCredit = PAD + 300, cBal = PAD + 12;
  const descW = cDesc - (cDebit + 20);
  ctx.fillStyle = INV_IMG.soft; ctx.fillRect(PAD, y, W - 2 * PAD, 44);
  y += 30;
  text('التاريخ', cDate, y, { bold: true });
  text('البيان', cDesc, y, { bold: true });
  text('مدين', cDebit, y, { bold: true, align: 'left' });
  text('دائن', cCredit, y, { bold: true, align: 'left' });
  text('الرصيد', cBal, y, { bold: true, align: 'left' });
  y += 14;

  const rowOut = (date, desc, debit, credit, balTxt, { muted = false } = {}) => {
    y += 30;
    ctx.font = F(17);
    const dl = wrapLines(ctx, desc, descW);
    const color = muted ? INV_IMG.muted : INV_IMG.text;
    text(date, cDate, y, { size: 16, color: INV_IMG.muted });
    dl.forEach((d, k) => text(d, cDesc, y + k * 24, { size: 17, color }));
    if (debit) text(fmt(debit), cDebit, y, { size: 17, align: 'left', color });
    if (credit) text(fmt(credit), cCredit, y, { size: 17, align: 'left', color });
    text(balTxt, cBal, y, { size: 17, bold: true, align: 'left', color });
    y += (dl.length - 1) * 24 + 12;
    hr(y);
  };
  if (before) rowOut('', `رصيد سابق (${hidden} حركة قبل كده)`, 0, 0, sideTxt(before.side), { muted: true });
  if (!all.length) rowOut('', 'لا توجد حركات', 0, 0, 'خالص', { muted: true });
  shown.forEach(r => rowOut(r.date ? fmtDate(r.date) : '', r.desc, r.debit, r.credit, sideTxt(r.side)));

  // الإجماليات
  const totDebit = all.reduce((a, r) => a + r.debit, 0);
  const totCredit = all.reduce((a, r) => a + r.credit, 0);
  y += 40;
  text('إجمالي المدين', R - 12, y, { size: 19 });
  text(`${fmt(totDebit)} ${cur}`, R - 260, y, { size: 19, bold: true });
  text('إجمالي الدائن', R - 480, y, { size: 19 });
  text(`${fmt(totCredit)} ${cur}`, R - 720, y, { size: 19, bold: true });
  y += 26;
  ctx.fillStyle = INV_IMG.soft; ctx.fillRect(PAD, y, W - 2 * PAD, 60);
  y += 40;
  text('الرصيد الحالي', R - 16, y, { size: 24, bold: true, color: INV_IMG.primary });
  text(bs.side ? `${fmt(bs.amount)} ${cur} ${SIDE_LABEL[bs.side]}` : 'خالص', PAD + 16, y, { size: 26, bold: true, color: INV_IMG.primary, align: 'left' });
  y += 20;
  if (isC && bal > 0) { y += 40; text('برجاء التكرم بسداد المستحق. شكراً لحضرتك', R, y, { size: 18, color: INV_IMG.muted }); }
  return y + PAD;
}

const statementImageBlob = (kind, id) => canvasBlob(1000, ctx => drawStatement(ctx, kind, id));

async function shareStatementImage(kind, id) {
  const p = byId(kind === 'customer' ? db.customers : db.suppliers, id);
  return shareImageBlob(await statementImageBlob(kind, id), `كشف-حساب-${p.name}.png`, p.phone, `كشف حساب: ${p.name} — ${db.settings.shopName}`);
}
