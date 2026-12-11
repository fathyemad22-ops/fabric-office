/* ========== الخزنة والمرتجعات وإرسال واتساب لأكتر من عميل ========== */
const treasuryState = { date: '' };

function renderTreasury(view) {
  const date = treasuryState.date || todayISO();
  const accs = accountsList();
  const moves = moneyMovements().filter(m => m.date === date);
  const inSum = moves.filter(m => m.amount > 0).reduce((a, m) => a + m.amount, 0);
  const outSum = moves.filter(m => m.amount < 0).reduce((a, m) => a - m.amount, 0);
  const closedToday = db.closings.find(c => c.date === date);
  const recentClosings = [...db.closings].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 10);

  view.innerHTML = `
    <div class="stats">
      ${accs.map(a => statCard(a.name, money(accountBalance(a.id)), 'accent')).join('')}
      ${statCard('الإجمالي معاك', money(accs.reduce((x, a) => x + accountBalance(a.id), 0)))}
    </div>
    <div class="toolbar">
      <label class="inline-field">اليوم <input type="date" id="trDate" value="${date}"></label>
      <span class="spacer"></span>
      <button class="btn btn-wa" id="trShare">مشاركة تقفيل اليوم (صورة)</button>
      ${can('payments') ? `<button class="btn" id="trTransfer">⇄ تحويل بين الحسابات</button>
      <button class="btn btn-primary" id="trClose">${closedToday ? '✓ اتقفل — تقفيل تاني' : 'تقفيل اليوم'}</button>` : ''}
    </div>
    <section class="card">
      <div class="card-head"><h3>حركة يوم ${fmtDate(date)}</h3>
        <span><span class="text-accent">داخل ${money(inSum)}</span> — <span class="text-warn">خارج ${money(outSum)}</span></span></div>
      ${moves.length ? `<div class="table-wrap"><table class="table compact">
        <thead><tr><th>البيان</th><th>الحساب</th><th>داخل</th><th>خارج</th></tr></thead>
        <tbody>${moves.map(m => `<tr><td>${esc(m.desc)}</td><td class="small">${esc(accountName(m.accountId))}</td>
          <td class="text-accent">${m.amount > 0 ? fmt(m.amount) : ''}</td><td class="text-warn">${m.amount < 0 ? fmt(-m.amount) : ''}</td></tr>`).join('')}</tbody>
      </table></div>` : emptyState('مفيش حركة فلوس في اليوم ده')}
    </section>
    <section class="card">
      <div class="card-head"><h3>آخر التقفيلات</h3></div>
      ${recentClosings.length ? `<div class="table-wrap"><table class="table compact">
        <thead><tr><th>اليوم</th>${accs.map(a => `<th>${esc(a.name)}</th>`).join('')}<th>الفرق</th><th>بواسطة</th></tr></thead>
        <tbody>${recentClosings.map(c => {
          const diff = (c.items || []).reduce((x, i) => x + i.diff, 0);
          return `<tr><td>${fmtDate(c.date)}</td>${accs.map(a => { const i = (c.items || []).find(x => x.accountId === a.id); return `<td>${i ? fmt(i.actual) : '—'}</td>`; }).join('')}
            <td class="${diff < 0 ? 'text-danger' : diff > 0 ? 'text-accent' : 'muted'}">${diff ? (diff > 0 ? '+' : '') + fmt(diff) : 'مظبوط'}</td><td class="small muted">${esc(c.createdBy || '')}</td></tr>`;
        }).join('')}</tbody></table></div>` : emptyState('لسه مفيش تقفيلات. في آخر كل يوم دوس "تقفيل اليوم" وعد الفلوس اللي معاك.')}
    </section>`;

  $('#trDate').onchange = e => { treasuryState.date = e.target.value; render(); };
  if ($('#trTransfer')) $('#trTransfer').onclick = openTransferForm;
  if ($('#trClose')) $('#trClose').onclick = () => openClosingForm(date);
  $('#trShare').onclick = () => shareClosingImage(date);
}

/* =====================================================
   تقفيل اليوم كصورة (للواتساب)
   ===================================================== */
function closingData(date) {
  const accs = accountsList();
  const moves = moneyMovements().filter(m => m.date === date);
  const closing = [...db.closings].filter(c => c.date === date).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
  const rows = accs.map(a => {
    const mv = moves.filter(m => m.accountId === a.id && m.kind !== 'closing');
    const inn = round2(mv.filter(m => m.amount > 0).reduce((x, m) => x + m.amount, 0));
    const out = round2(mv.filter(m => m.amount < 0).reduce((x, m) => x - m.amount, 0));
    const end = accountBalance(a.id, date);
    const diffs = round2(moves.filter(m => m.accountId === a.id && m.kind === 'closing').reduce((x, m) => x + m.amount, 0));
    const expected = round2(end - diffs);
    const start = round2(expected - inn + out);
    const it = closing && (closing.items || []).find(i => i.accountId === a.id);
    return { name: a.name, start, inn, out, expected, actual: it ? it.actual : null, diff: it ? it.diff : null, end };
  });
  return { date, accs, moves: moves.filter(m => m.kind !== 'closing'), closing, rows };
}

function drawClosing(ctx, d) {
  const W = 1100, PAD = 40, R = W - PAD;
  const C = INV_IMG;
  const font = invImgFont();
  const F = (size, bold) => `${bold ? '700' : '400'} ${size}px ${font}`;
  const text = (str, x, yy, { size = 19, bold = false, color = C.text, align = 'right' } = {}) => {
    ctx.font = F(size, bold); ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(String(str), x, yy);
  };
  const fit = (str, maxW, size, bold) => {
    ctx.font = F(size, bold); str = String(str);
    if (ctx.measureText(str).width <= maxW) return str;
    while (str.length > 1 && ctx.measureText(str + '…').width > maxW) str = str.slice(0, -1);
    return str + '…';
  };
  const GREEN = '#2f6b2a', RED = '#a3342b', YELLOW = '#fcd96b', GRID = '#3b3b3b', GRAY = '#e6e6e6';
  ctx.direction = 'rtl';
  let y = PAD;

  // الرأس
  if (SHOP_LOGO) {
    const LH = 170;
    drawShopLogo(ctx, R, y, LH);
    text(`تقفيل يوم ${fmtDate(d.date)}`, PAD, y + 70, { size: 32, bold: true, align: 'left' });
    text(d.closing ? `اتقفل بواسطة ${d.closing.createdBy || ''}` : 'لسه متقفلش', PAD, y + 106, { size: 18, color: C.muted, align: 'left' });
    y += LH + 16;
  } else {
    y += 36;
    text(db.settings.shopName || '', R, y, { size: 32, bold: true, color: C.primary });
    text(`تقفيل يوم ${fmtDate(d.date)}`, PAD, y, { size: 30, bold: true, align: 'left' });
    y += 30;
    text(d.closing ? `اتقفل بواسطة ${d.closing.createdBy || ''}` : 'لسه متقفلش', PAD, y, { size: 18, color: C.muted, align: 'left' });
    y += 20;
  }
  ctx.fillStyle = C.primary; ctx.fillRect(PAD, y, W - 2 * PAD, 3);
  y += 24;
  const wmTop = y;

  // ملخص الحسابات
  const closed = !!d.closing;
  const heads = ['الحساب', 'أول اليوم', 'داخل', 'خارج', 'المفروض'].concat(closed ? ['الفعلي', 'الفرق'] : []);
  const n = heads.length;
  const firstW = 200, cw = (W - 2 * PAD - firstW) / (n - 1);
  const colX = i => (i === 0 ? [R - firstW, R] : [R - firstW - i * cw, R - firstW - (i - 1) * cw]);
  const mid = i => (colX(i)[0] + colX(i)[1]) / 2;
  const rh = 50;
  const gridRow = (yy, fill) => {
    ctx.fillStyle = fill; ctx.fillRect(PAD, yy, W - 2 * PAD, rh);
    ctx.strokeStyle = GRID; ctx.lineWidth = 1; ctx.strokeRect(PAD + 0.5, yy + 0.5, W - 2 * PAD - 1, rh);
    for (let i = 1; i < n; i++) { const x = colX(i)[1]; ctx.beginPath(); ctx.moveTo(x + 0.5, yy); ctx.lineTo(x + 0.5, yy + rh); ctx.stroke(); }
  };
  gridRow(y, YELLOW);
  heads.forEach((h, i) => text(h, mid(i), y + 33, { size: 19, bold: true, align: 'center' }));
  y += rh;
  const tot = { start: 0, inn: 0, out: 0, expected: 0, actual: 0, diff: 0 };
  d.rows.forEach(r => {
    gridRow(y, '#ffffff');
    text(fit(r.name, firstW - 16, 19, true), mid(0), y + 33, { size: 19, bold: true, align: 'center' });
    text(fmt(r.start), mid(1), y + 33, { align: 'center' });
    text(r.inn ? fmt(r.inn) : '-', mid(2), y + 33, { align: 'center', bold: !!r.inn, color: r.inn ? GREEN : C.text });
    text(r.out ? fmt(r.out) : '-', mid(3), y + 33, { align: 'center', bold: !!r.out, color: r.out ? RED : C.text });
    text(fmt(r.expected), mid(4), y + 33, { align: 'center', bold: true });
    if (closed) {
      text(r.actual === null ? '-' : fmt(r.actual), mid(5), y + 33, { align: 'center', bold: true });
      text(!r.diff ? 'مظبوط' : (r.diff > 0 ? `زيادة ${fmt(r.diff)}` : `عجز ${fmt(-r.diff)}`), mid(6), y + 33, { align: 'center', size: 17, bold: !!r.diff, color: r.diff < 0 ? RED : r.diff > 0 ? GREEN : C.muted });
    }
    Object.keys(tot).forEach(k => { tot[k] += num(r[k]); });
    y += rh;
  });
  if (d.rows.length > 1) {
    gridRow(y, GRAY);
    text('الإجمالي', mid(0), y + 33, { size: 19, bold: true, align: 'center' });
    text(fmt(round2(tot.start)), mid(1), y + 33, { align: 'center', bold: true });
    text(fmt(round2(tot.inn)), mid(2), y + 33, { align: 'center', bold: true, color: GREEN });
    text(fmt(round2(tot.out)), mid(3), y + 33, { align: 'center', bold: true, color: RED });
    text(fmt(round2(tot.expected)), mid(4), y + 33, { align: 'center', bold: true });
    if (closed) {
      text(fmt(round2(tot.actual)), mid(5), y + 33, { align: 'center', bold: true });
      const td = round2(tot.diff);
      text(!td ? 'مظبوط' : (td > 0 ? `زيادة ${fmt(td)}` : `عجز ${fmt(-td)}`), mid(6), y + 33, { align: 'center', bold: true, color: td < 0 ? RED : td > 0 ? GREEN : C.muted });
    }
    y += rh;
  }

  // حركة اليوم
  y += 34;
  text('حركة اليوم', R, y, { size: 22, bold: true, color: C.primary });
  y += 14;
  if (!d.moves.length) { y += 34; text('مفيش حركة فلوس في اليوم ده', R, y, { color: C.muted }); }
  else {
    const cA = 170, cIn = 140, cOut = 140;
    const xIn = PAD + cOut, xA = xIn + cIn; // الأعمدة من الشمال: خارج | داخل | الحساب | البيان
    ctx.fillStyle = C.soft; ctx.fillRect(PAD, y, W - 2 * PAD, 40);
    text('البيان', R - 12, y + 27, { size: 17, bold: true });
    text('الحساب', xA + cA / 2, y + 27, { size: 17, bold: true, align: 'center' });
    text('داخل', xIn + cIn / 2, y + 27, { size: 17, bold: true, align: 'center' });
    text('خارج', PAD + cOut / 2, y + 27, { size: 17, bold: true, align: 'center' });
    y += 40;
    d.moves.forEach(m => {
      y += 34;
      text(fit(m.desc, R - (xA + cA) - 24, 17), R - 12, y, { size: 17 });
      text(fit(accountName(m.accountId), cA - 10, 16), xA + cA / 2, y, { size: 16, color: C.muted, align: 'center' });
      if (m.amount > 0) text(fmt(m.amount), xIn + cIn / 2, y, { bold: true, color: GREEN, align: 'center' });
      else text(fmt(-m.amount), PAD + cOut / 2, y, { bold: true, color: RED, align: 'center' });
      y += 12; ctx.fillStyle = C.line; ctx.fillRect(PAD, y, W - 2 * PAD, 1);
    });
  }
  drawWatermark(ctx, PAD, wmTop, W - PAD, y, font, 0.15);
  if (d.closing && d.closing.note) { y += 36; text(`ملاحظات: ${d.closing.note}`, R, y, { size: 17, color: C.muted }); }
  return y + PAD;
}

const closingImageBlob = d => canvasBlob(1100, ctx => drawClosing(ctx, d));

async function shareClosingImage(date) {
  const d = closingData(date);
  let sent = false;
  try { sent = await shareImageBlob(await closingImageBlob(d), `تقفيل-${date}.png`, '', `تقفيل يوم ${fmtDate(date)} — ${db.settings.shopName || ''}`); }
  catch (e) { console.error(e); }
  if (sent) return;
  // التطبيق القديم: نبعت كلام
  const cur = db.settings.currency;
  const lines = [`*تقفيل يوم ${fmtDate(date)}* — ${db.settings.shopName || ''}`, ''];
  d.rows.forEach(r => lines.push(`${r.name}: أول اليوم ${fmt(r.start)} + داخل ${fmt(r.inn)} - خارج ${fmt(r.out)} = ${fmt(r.expected)} ${cur}` +
    (r.actual !== null ? ` — الفعلي ${fmt(r.actual)}${r.diff ? ` (${r.diff > 0 ? 'زيادة' : 'عجز'} ${fmt(Math.abs(r.diff))})` : ''}` : '')));
  openWhatsApp('', lines.join('\n'));
}

function openTransferForm() {
  const accs = accountsList();
  if (accs.length < 2) return toast('ضيف حساب تاني من الإعدادات الأول', 'error');
  openModal('تحويل بين الحسابات', `
    <form id="trForm" class="form-grid">
      ${accountSelectHtml('from', accs[0].id, 'من')}
      ${accountSelectHtml('to', accs[1].id, 'إلى')}
      ${field('المبلغ', 'amount', '', { type: 'number', required: true, attrs: 'step="any" min="0.01"' })}
      ${field('التاريخ', 'date', todayISO(), { type: 'date', required: true })}
      ${field('ملاحظات', 'note', '', { hint: 'مثلاً: سحبت من فودافون كاش' })}
      <div class="form-actions field-full"><button class="btn btn-primary" type="submit">حفظ التحويل</button><button class="btn" type="button" data-close>إلغاء</button></div>
    </form>`);
  $('#trForm').onsubmit = e => {
    e.preventDefault();
    const d = formData(e.target);
    if (d.from === d.to) return toast('اختار حسابين مختلفين', 'error');
    if (num(d.amount) <= 0) return toast('اكتب مبلغ صحيح', 'error');
    saveTransfer({ from: d.from, to: d.to, amount: d.amount, date: d.date, note: d.note.trim() });
    closeModal(); toast('تم التحويل'); render();
  };
}

function openClosingForm(date) {
  const accs = accountsList();
  openModal(`تقفيل يوم ${fmtDate(date)}`, `
    <form id="clForm">
      <p class="muted">عد الفلوس اللي معاك فعلاً في كل حساب واكتبها. لو فيه فرق، السيستم بيسجله ويظبط الرصيد عليه.</p>
      <table class="table compact closing-table">
        <thead><tr><th>الحساب</th><th>المفروض</th><th>الفعلي</th><th>الفرق</th></tr></thead>
        <tbody>${accs.map(a => { const exp = accountBalance(a.id, date); return `<tr data-acc="${esc(a.id)}" data-exp="${exp}">
          <td><b>${esc(a.name)}</b></td><td>${fmt(exp)}</td>
          <td><input type="number" step="any" name="act_${esc(a.id)}" value="${exp}" aria-label="الفعلي في ${esc(a.name)}"></td><td class="cl-diff muted">مظبوط</td></tr>`; }).join('')}</tbody>
      </table>
      ${field('ملاحظات', 'note', '')}
      <div class="form-actions"><button class="btn btn-primary" type="submit">تقفيل اليوم</button><button class="btn" type="button" data-close>إلغاء</button></div>
    </form>`);
  const form = $('#clForm');
  form.oninput = () => $$('tr[data-acc]', form).forEach(tr => {
    const diff = round2(num($('input', tr).value) - num(tr.dataset.exp));
    const cell = $('.cl-diff', tr);
    cell.textContent = diff ? (diff > 0 ? `زيادة ${fmt(diff)}` : `عجز ${fmt(-diff)}`) : 'مظبوط';
    cell.className = 'cl-diff ' + (diff < 0 ? 'text-danger' : diff > 0 ? 'text-accent' : 'muted');
  });
  form.onsubmit = e => {
    e.preventDefault();
    const items = $$('tr[data-acc]', form).map(tr => ({ accountId: tr.dataset.acc, expected: num(tr.dataset.exp), actual: num($('input', tr).value) }));
    saveClosing(date, items, form.note.value.trim());
    const diff = items.reduce((a, i) => a + i.actual - i.expected, 0);
    closeModal(); toast(diff ? `تم التقفيل — الفرق ${fmt(diff)}` : 'تم التقفيل — الخزنة مظبوطة 👌'); render();
  };
}

/* =====================================================
   المرتجعات
   ===================================================== */
function renderReturns(view) {
  const list = [...db.returns].sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
  view.innerHTML = `
    <div class="toolbar">
      <span class="muted">المرتجع بيرجّع التوب للمخزن (من العميل) أو بيطلّعه (للمورد)، وبيظبط الحساب لوحده.</span>
      <span class="spacer"></span>
      ${can('sales') ? '<button class="btn btn-primary" id="retSale">+ مرتجع من عميل</button>' : ''}
      ${can('purchases') ? '<button class="btn" id="retPur">+ مرتجع لمورد</button>' : ''}
    </div>
    ${list.length ? `<div class="table-wrap card"><table class="table">
      <thead><tr><th>رقم</th><th>التاريخ</th><th>النوع</th><th>الاسم</th><th>التوبات</th><th>القيمة</th><th>فلوس رجعت</th><th></th></tr></thead>
      <tbody>${list.map(r => `<tr>
        <td><b>${r.no}</b></td><td>${fmtDate(r.date)}</td>
        <td>${r.kind === 'sale' ? '<span class="badge ok">من عميل</span>' : '<span class="badge warn">لمورد</span>'}</td>
        <td>${esc(partyName(r.kind === 'sale' ? 'customer' : 'supplier', r.partyId))}</td>
        <td class="small">${r.lines.map(l => `${esc(l.name)}: ${l.bolts.length}`).join('، ')}</td>
        <td>${money(r.total)}</td><td>${r.refund ? money(r.refund) + ` <small class="muted">${esc(accountName(r.refundAccount))}</small>` : '—'}</td>
        <td class="actions">${can('edit') ? `<button class="btn btn-sm" data-edit="${r.id}">تعديل</button> <button class="btn btn-sm btn-ghost-danger" data-del="${r.id}">إلغاء</button>` : ''}</td></tr>`).join('')}</tbody>
    </table></div>` : emptyState('مفيش مرتجعات')}`;
  if ($('#retSale')) $('#retSale').onclick = () => openReturnForm('sale');
  if ($('#retPur')) $('#retPur').onclick = () => openReturnForm('purchase');
  view.onclick = async e => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { const r = byId(db.returns, ed.dataset.edit); if (r) openReturnForm(r.kind, r.id); return; }
    const b = e.target.closest('[data-del]'); if (!b) return;
    const r = byId(db.returns, b.dataset.del);
    if (!(await confirmDialog(`إلغاء المرتجع رقم ${r.no}؟ التوبات هترجع زي ما كانت قبله.`, 'إلغاء المرتجع'))) return;
    const err = deleteReturn(r.id);
    if (err) return toast(err, 'error');
    toast('تم إلغاء المرتجع'); render();
  };
}

function openReturnForm(kind, editId) {
  const isS = kind === 'sale';
  const old = editId ? byId(db.returns, editId) : null;
  const parties = (isS ? db.customers : db.suppliers).map(p => ({ value: p.id, label: p.name }));
  if (!parties.length) return toast(`مفيش ${isS ? 'عملاء' : 'موردين'}`, 'error');
  // في التعديل: توبات المرتجع القديم بترجع تبان كأن المرتجع متعملش
  const oldIds = new Set(old ? old.lines.filter(l => !l.manual).flatMap(l => l.bolts.map(b => b.boltId)) : []);
  const oldItems = !old ? [] : old.lines.filter(l => !l.manual).flatMap(l => l.bolts.map(b => {
    const bolt = byId(db.bolts, b.boltId);
    const ref = isS ? byId(db.sales, b.saleId) : byId(db.purchases, b.purchaseId);
    const rl = ref && ref.lines.find(x => x.fabricId === l.fabricId);
    return { bolt: { id: b.boltId, no: b.no, length: num(b.origLength) || (bolt ? num(bolt.length) : num(b.length)) }, price: rl ? rl.price : l.price,
      fabricId: l.fabricId, name: l.name, unit: l.unit, grade: l.grade || '', ref: ref || { no: '—', date: old.date }, cost: b.cost };
  }));
  openModal(old ? `تعديل المرتجع رقم ${old.no}` : (isS ? 'مرتجع من عميل' : 'مرتجع لمورد'), `
    <form id="retForm">
      <div class="form-grid">
        ${selectField(isS ? 'العميل' : 'المورد', 'party', parties, '', { required: true, placeholder: '— اختر —' })}
        ${field('التاريخ', 'date', todayISO(), { type: 'date', required: true })}
      </div>
      <div id="retRows" class="ret-rows"></div>
      <div id="manRows" class="ret-rows"></div>
      <div class="row-actions">
        <button type="button" class="btn btn-sm" id="retAdd">+ توب برقمه</button>
        <button type="button" class="btn btn-sm" id="manAdd">+ صنف بإيدي</button>
      </div>
      <datalist id="retFabrics">${sortedFabrics().map(f => `<option value="${esc(fabricLabel(f))}">`).join('')}</datalist>
      <div class="totals">
        <div class="grand"><span>قيمة المرتجع</span><b id="retTotal">0</b></div>
        <label><span>${isS ? 'فلوس رجعناها للعميل' : 'فلوس رجعها المورد'}</span><input type="number" name="refund" step="any" min="0" value="" placeholder="0"></label>
        ${accountSelectHtml('refundAccount', 'cash', isS ? 'من' : 'في')}
        <small class="muted">${isS ? 'لو مرجعتش فلوس، قيمة المرتجع بتتخصم من حساب العميل.' : 'لو المورد مرجعش فلوس، قيمة المرتجع بتتخصم من حسابه.'}</small>
      </div>
      ${field('السبب', 'note', '', { hint: 'مثلاً: عيب صباغة' })}
      <div class="form-actions"><button class="btn btn-primary" type="submit">حفظ المرتجع</button><button class="btn" type="button" data-close>إلغاء</button></div>
    </form>`, { wide: true });
  const form = $('#retForm');
  // كل سطر: رقم التوب + الأمتار + سعر الترجيع
  let rows = [];
  const newRow = () => ({ q: '', boltId: '', meters: '', price: '' });
  const avail = () => {
    if (!form.party.value) return [];
    const list = returnableBolts(kind, form.party.value).filter(x => !oldIds.has(x.bolt.id));
    return old && form.party.value === old.partyId ? oldItems.concat(list) : list;
  };
  const itemOf = r => avail().find(x => x.bolt.id === r.boltId);
  const rowValue = r => round2(num(r.meters) * num(r.price));
  const rowHtml = (r, i) => {
    const x = r.boltId ? itemOf(r) : null;
    const hits = !x && r.q ? avail().filter(a => String(a.bolt.no) === r.q.replace(/^#/, '').trim()) : [];
    const info = x ? `<span class="ret-info">${esc(x.name)}${x.grade ? esc(gradeTag(x)) : ''} <span class="muted small">— طوله ${fmt(x.bolt.length)} — فاتورة ${x.ref.no} بسعر ${fmt(x.price)}</span></span>`
      : hits.length > 1 ? `<select data-k="pick" aria-label="اختار التوب"><option value="">فيه أكتر من توب بالرقم ده — اختار</option>${hits.map(h => `<option value="${h.bolt.id}">${esc(h.name)} — فاتورة ${h.ref.no} — ${fmt(h.bolt.length)}</option>`).join('')}</select>`
      : r.q ? `<span class="ret-info text-warn small">${isS ? 'التوب ده مش متباع للعميل ده' : 'التوب ده مش في المخزن من المورد ده'}</span>` : '';
    return `<div class="ret-row" data-i="${i}">
      <label class="field ret-no"><span>رقم التوب</span><input data-k="q" list="retNos" value="${esc(r.q)}" placeholder="مثلاً 14" inputmode="numeric" autocomplete="off"></label>
      <label class="field ret-m"><span>الأمتار</span><input type="number" step="any" min="0" data-k="meters" value="${esc(r.meters)}"></label>
      <label class="field ret-p"><span>سعر الترجيع</span><input type="number" step="any" min="0" data-k="price" value="${esc(r.price)}"></label>
      <div class="ret-val"><span class="muted small">القيمة</span><b>${fmt(rowValue(r))}</b></div>
      ${rows.length > 1 ? `<button type="button" class="icon-btn" data-rm="${i}" aria-label="حذف السطر">✕</button>` : ''}
      <div class="ret-sub">${info}</div>
    </div>`;
  };
  const draw = () => {
    const nos = [...new Set(avail().map(x => String(x.bolt.no)))];
    $('#retRows').innerHTML = (form.party.value && !avail().length && !manuals.length ? emptyState(isS ? 'مفيش توبات متباعة للعميل ده — استخدم "+ صنف بإيدي" واكتب الصنف بنفسك' : 'مفيش توبات في المخزن من المورد ده — استخدم "+ صنف بإيدي"') : '')
      + (form.party.value && !avail().length ? '' : rows.map(rowHtml).join('')) + `<datalist id="retNos">${nos.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;
    total();
  };
  const total = () => {
    const ok = rows.filter(r => r.boltId);
    const mok = manuals.filter(r => String(r.name).trim() && num(r.meters) > 0);
    const t = round2(ok.reduce((a, r) => a + rowValue(r), 0) + mok.reduce((a, r) => a + rowValue(r), 0));
    const m = round2(ok.reduce((a, r) => a + num(r.meters), 0) + mok.reduce((a, r) => a + num(r.meters), 0));
    const n = ok.length + mok.length;
    $('#retTotal').textContent = `${money(t)} — ${n} ${n === 1 ? 'سطر' : 'سطور'}${m ? ` (${fmt(m)} متر)` : ''}`;
  };
  // ---- السطور اليدوية: اسم الصنف بالكتابة + الأمتار + سعر الترجيع ----
  let manuals = [];
  const manHtml = (r, i) => `<div class="ret-row man-row" data-m="${i}">
      <label class="field ret-name"><span>اسم الصنف</span><input data-mk="name" list="retFabrics" value="${esc(r.name)}" placeholder="اكتب الصنف" autocomplete="off"></label>
      <label class="field ret-m"><span>الأمتار</span><input type="number" step="any" min="0" data-mk="meters" value="${esc(r.meters)}"></label>
      <label class="field ret-p"><span>سعر الترجيع</span><input type="number" step="any" min="0" data-mk="price" value="${esc(r.price)}"></label>
      <div class="ret-val"><span class="muted small">القيمة</span><b>${fmt(rowValue(r))}</b></div>
      <button type="button" class="icon-btn" data-mrm="${i}" aria-label="حذف السطر">✕</button>
      <div class="ret-sub"><span class="muted small">صنف مكتوب بإيدك — مش مربوط بفاتورة ولا بالمخزن</span></div>
    </div>`;
  const drawMan = () => { if ($('#manRows')) $('#manRows').innerHTML = manuals.map(manHtml).join(''); total(); };
  // لما التوب يتعرف: الأمتار = طوله، والسعر = سعر الفاتورة (والاتنين يتعدلوا)
  const setBolt = (r, x) => { r.boltId = x ? x.bolt.id : ''; if (x) { r.q = String(x.bolt.no); r.meters = num(x.bolt.length); r.price = num(x.price); } };
  let redrawing = false; // لما السطر بيتبدل الخانة القديمة بتبعت change تاني — نتجاهله
  const redrawRow = (i, focusKey) => {
    if (redrawing) return;
    const el = $(`.ret-row[data-i="${i}"]`, form); if (!el) return draw();
    redrawing = true;
    try { redrawRowNow(el, i, focusKey); } finally { redrawing = false; }
  };
  const redrawRowNow = (el, i, focusKey) => {
    const tmp = document.createElement('div'); tmp.innerHTML = rowHtml(rows[i], i);
    el.replaceWith(tmp.firstElementChild);
    if (focusKey) { const f = $(`.ret-row[data-i="${i}"] [data-k=${focusKey}]`, form); if (f) f.focus(); }
    total();
  };
  const reset = () => {
    // المورد: بنبدأ بسطر "صنف بإيدي" (من غير رقم توب) — ولو عايز رقم التوب يدوس "+ توب برقمه"
    rows = isS ? [newRow()] : [];
    // عميل ملوش توبات متباعة: نفتح سطر "صنف بإيدي" علطول
    if ((!isS || (form.party.value && !avail().length)) && !manuals.length) { manuals.push({ name: '', meters: '', price: '' }); drawMan(); }
    draw();
  };
  form.party.onchange = reset;
  if (old) {
    form.party.value = old.partyId; form.party.disabled = true;
    form.date.value = old.date; form.refund.value = old.refund || ''; form.refundAccount.value = old.refundAccount || 'cash'; form.note.value = old.note || '';
    rows = old.lines.filter(l => !l.manual).flatMap(l => l.bolts.map(b => ({ q: String(b.no), boltId: b.boltId, meters: b.length, price: l.price })));
    manuals = old.lines.filter(l => l.manual).map(l => ({ name: l.name, meters: lineMeters(l), price: l.price }));
    if (!rows.length && isS) rows = [newRow()];
    draw(); drawMan();
    $('#retForm button[type=submit]').textContent = 'حفظ التعديل';
  }
  if ($('#manAdd')) $('#manAdd').onclick = () => {
    manuals.push({ name: '', meters: '', price: '' }); drawMan(); draw();
    const n = $(`.man-row[data-m="${manuals.length - 1}"] [data-mk=name]`, form); if (n) n.focus();
  };
  if ($('#manRows')) {
    $('#manRows').addEventListener('input', e => {
      const row = e.target.closest('.man-row'); if (!row) return;
      const r = manuals[+row.dataset.m]; r[e.target.dataset.mk] = e.target.value;
      $('.ret-val b', row).textContent = fmt(rowValue(r)); total();
    });
    // لو اخترت صنف موجود، السعر يتكتب بسعر بيعه لو لسه فاضي
    $('#manRows').addEventListener('change', e => {
      if (e.target.dataset.mk !== 'name') return;
      const row = e.target.closest('.man-row'); const r = manuals[+row.dataset.m];
      const f = db.fabrics.find(x => fabricLabel(x) === r.name.trim());
      if (f && !num(r.price)) { r.price = num(isS ? f.price : (f.cost || f.price)); const p = $('[data-mk=price]', row); if (p) p.value = r.price; $('.ret-val b', row).textContent = fmt(rowValue(r)); total(); }
    });
    $('#manRows').addEventListener('click', e => {
      const b = e.target.closest('[data-mrm]'); if (!b) return;
      manuals.splice(+b.dataset.mrm, 1); drawMan(); draw();
    });
  }
  $('#retAdd').onclick = () => { rows.push(newRow()); draw(); const q = $(`.ret-row[data-i="${rows.length - 1}"] [data-k=q]`, form); if (q) q.focus(); };
  $('#retRows').addEventListener('input', e => {
    const row = e.target.closest('.ret-row'); if (!row) return;
    const i = +row.dataset.i, r = rows[i], k = e.target.dataset.k;
    if (k === 'meters' || k === 'price') { r[k] = e.target.value; $('.ret-val b', row).textContent = fmt(rowValue(r)); total(); }
  });
  $('#retRows').addEventListener('change', e => {
    const row = e.target.closest('.ret-row'); if (!row || redrawing || !row.isConnected) return;
    const i = +row.dataset.i, r = rows[i], k = e.target.dataset.k;
    if (k === 'q') {
      r.q = e.target.value.trim(); r.boltId = '';
      const hits = avail().filter(a => String(a.bolt.no) === r.q.replace(/^#/, '').trim());
      if (hits.length === 1) setBolt(r, hits[0]);
      redrawRow(i, hits.length === 1 ? 'meters' : null);
    }
    if (k === 'pick') { setBolt(r, avail().find(a => a.bolt.id === e.target.value)); redrawRow(i, 'meters'); }
  });
  $('#retRows').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    rows.splice(+b.dataset.rm, 1); draw();
  });
  if (!old) reset();
  form.onsubmit = async e => {
    e.preventDefault();
    if (!form.party.value) return toast('اختار الاسم', 'error');
    const bad = rows.find(r => r.q && !r.boltId);
    if (bad) return toast(`التوب رقم ${bad.q} مش متعرف — اتأكد من الرقم`, 'error');
    const items = rows.filter(r => r.boltId).map(r => ({ boltId: r.boltId, meters: r.meters, price: r.price }));
    const manual = manuals.map(r => ({ name: r.name, meters: r.meters, price: r.price }));
    if (!items.length && !manual.some(m => String(m.name).trim())) return toast(isS ? 'اكتب رقم التوب، أو دوس "+ صنف بإيدي"' : 'اكتب الصنف اللي رجعته والأمتار والسعر', 'error');
    if (old) {
      const err = updateReturn(old.id, { date: form.date.value, items, manual, refund: form.refund.value, refundAccount: form.refundAccount.value, note: form.note.value.trim() });
      if (err) return toast(err, 'error');
      closeModal(); toast('تم تعديل المرتجع'); render();
      return;
    }
    let reserved;
    try { reserved = await Backend.reserve('return', uid(), [], true); }
    catch (er) { return toast('مقدرتش أحفظ — اتأكد من النت وجرب تاني', 'error'); }
    const err = saveReturn({ kind, partyId: form.party.value, date: form.date.value, items, manual, refund: form.refund.value, refundAccount: form.refundAccount.value, note: form.note.value.trim() }, { no: reserved.no });
    if (err) return toast(err, 'error');
    closeModal(); toast('تم حفظ المرتجع'); render();
  };
}

/* =====================================================
   إرسال واتساب لأكتر من عميل (واحد ورا التاني)
   واتساب مش بيسمح بإرسال أوتوماتيك ببلاش، فالسيستم بيفتح الشات والرسالة جاهزة
   وانت تدوس إرسال. ده بيحمي رقمك من الحظر.
   ===================================================== */
function openWaQueue(items, title = 'إرسال واتساب') {
  if (!items.length) return toast('مفيش حد في القائمة', 'error');
  let i = 0;
  const sent = new Set();
  const draw = () => {
    const it = items[i];
    $('#modalBody').innerHTML = `
      <div class="wa-queue">
        <div class="wa-progress"><span>${sent.size} من ${items.length} اتبعتلهم</span><div class="bar"><i style="width:${(sent.size / items.length * 100).toFixed(1)}%"></i></div></div>
        <div class="wa-card">
          <div class="wa-to"><b>${esc(it.name)}</b> <span dir="ltr" class="muted">${esc(it.phone || 'مفيش رقم')}</span> ${sent.has(i) ? '<span class="badge ok">اتبعت</span>' : ''}</div>
          <pre class="wa-text">${esc(it.text)}</pre>
        </div>
        <div class="form-actions">
          <button class="btn btn-wa" id="waOpen" ${it.phone ? '' : 'disabled'}>فتح واتساب وإرسال</button>
          <button class="btn" id="waPrev" ${i === 0 ? 'disabled' : ''}>السابق</button>
          <button class="btn btn-primary" id="waNext">${i === items.length - 1 ? 'خلصت' : 'التالي ←'}</button>
        </div>
        <p class="muted small">💡 عشان رقمك يفضل في أمان: ابعت لعدد معقول في اليوم، وخلي الرسالة شخصية.</p>
      </div>`;
    $('#waOpen').onclick = () => { openWhatsApp(it.phone, it.text); sent.add(i); setTimeout(draw, 300); };
    $('#waPrev').onclick = () => { i--; draw(); };
    $('#waNext').onclick = () => { if (i === items.length - 1) { closeModal(); toast(`تم — اتبعت لـ ${sent.size} من ${items.length}`); return; } i++; draw(); };
  };
  openModal(title, '', { wide: true });
  draw();
}

function reminderText(c, d) {
  const cur = db.settings.currency;
  return [`أهلاً أستاذ ${c.name} 👋`, `معاك ${db.settings.shopName}.`, '',
    `رصيد حضرتك عندنا: ${fmt(d.balance)} ${cur}`,
    d.overdue > 0 ? `والمستحق دلوقتي حسب الاتفاق: *${fmt(d.overdue)} ${cur}*` : '',
    `القسط الأسبوعي: ${fmt(d.weekly)} ${cur}`, '', 'برجاء التكرم بالسداد، وشكراً لحضرتك 🌹'].filter((x, k, arr) => x !== '' || arr[k - 1] !== '').join('\n');
}
