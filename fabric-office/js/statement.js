/* ========== كشف الحساب التفصيلي ==========
   نفس ترتيب شيت الإكسل: ملخص فوق (الرصيد السابق، المبيعات بالدرجات، المرتجعات،
   السداد حسب طريقة الدفع، الكمية) وتحته كل حركة بتفاصيلها:
   التاريخ | رقم الإذن | البيان | الصنف | الدرجة | البضاعة (متر/سعر/قيمة) | المرتجع (متر/سعر/قيمة) | دفعات | الرصيد
   ومعاه فترة (من / إلى): اللي قبل "من" بيتجمع في "الرصيد السابق". */

const stmtPeriod = {}; // الفترة المختارة لكل طرف: { 'customer:id': { from, to } }

// شكل الكشف: 'simple' (مختصر: مدين / دائن / رصيد) أو 'detail' (تفصيلي زي شيت الإكسل). بيتفتكر على الجهاز
const STMT_MODE_KEY = 'fabricOffice.stmtMode';
function stmtMode() { try { return localStorage.getItem(STMT_MODE_KEY) === 'detail' ? 'detail' : 'simple'; } catch (e) { return 'simple'; } }
function setStmtMode(m) { try { localStorage.setItem(STMT_MODE_KEY, m); } catch (e) { /* مش مهم */ } }
const stmtBodyHtml = (d, opts) => (stmtMode() === 'detail' ? statementHtml(d, opts) : statementSimpleHtml(d, opts));
const stmtImageBlob = d => (stmtMode() === 'detail' ? statementImageBlob(d) : statementSimpleImageBlob(d));

/* ---------- البيانات ----------
   كل حركة: inc = بتزود المستحق (بضاعة / شحن / قيد مدين / رد مبلغ)، dec = بتقلله (مرتجع / دفعة / خصم)
   col = العمود اللي القيمة بتظهر فيه: 'goods' | 'ret' | 'pay' */
function partyEvents(kind, id) {
  const isC = kind === 'customer';
  const ev = [];
  const push = o => ev.push(Object.assign({ date: '', ref: '', type: '', item: '', grade: '', meters: 0, price: 0, inc: 0, dec: 0, col: 'goods', cat: '' }, o, { seq: ev.length }));

  (isC ? db.sales : db.purchases).forEach(inv => {
    if ((isC ? inv.customerId : inv.supplierId) !== id) return;
    const src = `${isC ? 'sale' : 'purchase'}:${inv.id}`;
    inv.lines.forEach(l => push({ date: inv.date, ref: inv.no, type: isC ? 'مبيعات' : 'مشتريات', item: l.name, grade: isC ? lineGrade(l) : '',
      meters: lineMeters(l), price: num(l.price), inc: lineTotal(l), col: 'goods', cat: 'sale', src }));
    if (num(inv.shipping)) push({ date: inv.date, ref: inv.no, type: 'شحن / مشال', inc: num(inv.shipping), col: 'goods', cat: 'ship', src });
    if (num(inv.discount)) push({ date: inv.date, ref: inv.no, type: 'خصم على الفاتورة', dec: num(inv.discount), col: 'pay', cat: 'discount', src });
    if (num(inv.paid)) push({ date: inv.date, ref: inv.no, type: isC ? 'سداد مع الفاتورة' : 'دفعة مع الفاتورة', item: accountName(inv.paidAccount || 'cash'),
      dec: num(inv.paid), col: 'pay', cat: 'pay', acc: inv.paidAccount || 'cash', src });
  });
  db.payments.forEach(p => {
    if (p.party !== kind || p.partyId !== id) return;
    push({ date: p.date, type: isC ? 'سداد' : 'دفعة للمورد', item: accountName(p.accountId || 'cash') + (p.note ? ` — ${p.note}` : ''),
      dec: num(p.amount), col: 'pay', cat: 'pay', acc: p.accountId || 'cash', src: `pay:${p.id}` });
  });
  db.adjustments.forEach(a => {
    if (a.party !== kind || a.partyId !== id) return;
    const e = adjustmentEffect(a, kind);
    if (e >= 0) push({ date: a.date, type: 'قيد مدين', item: a.note || '', inc: e, col: 'goods', cat: 'adjInc', src: `adj:${a.id}` });
    else push({ date: a.date, type: isC ? 'خصم مسموح به' : 'قيد', item: a.note || '', dec: -e, col: 'pay', cat: 'adjDec', src: `adj:${a.id}` });
  });
  db.returns.forEach(r => {
    if (r.kind !== (isC ? 'sale' : 'purchase') || r.partyId !== id) return;
    r.lines.forEach(l => push({ date: r.date, ref: r.no, type: 'مرتجعات', item: l.name, grade: isC ? lineGrade(l) : '',
      meters: lineMeters(l), price: num(l.price), dec: lineTotal(l), col: 'ret', cat: 'return' }));
    if (num(r.refund)) push({ date: r.date, ref: r.no, type: isC ? 'رد مبلغ للعميل' : 'رد مبلغ من المورد', item: accountName(r.refundAccount || 'cash'),
      inc: num(r.refund), col: 'goods', cat: 'refund' });
  });
  return ev;
}

// merge = true: لو الشخص ده مربوط بحساب تاني (عميل ↔ مورد) الحسابين بيتجمعوا في كشف واحد
function statementData(kind, id, from = '', to = '', merge = true) {
  const isC = kind === 'customer';
  const party = byId(isC ? db.customers : db.suppliers, id) || {};
  const other = merge ? linkedParty(kind, id) : null;
  const ev = partyEvents(kind, id);
  let opening = num(party.opening);
  if (other) {
    // حركات الحساب التاني بتتقلب: اللي بيزود حسابه هناك بيقلل حسابه هنا
    const oLabel = { sale: isC ? 'مشتريات منه' : 'مبيعات له', pay: isC ? 'دفعة له' : 'سداد منه', return: isC ? 'مرتجع ليه' : 'مرتجع منه' };
    partyEvents(otherKind(kind), other.id).forEach(e => {
      ev.push(Object.assign({}, e, {
        inc: e.dec, dec: e.inc, col: e.dec ? 'goods' : 'pay', cat: 'x' + e.cat, other: true,
        type: oLabel[e.cat] || `${e.type} (${isC ? 'حسابه كمورد' : 'حسابه كعميل'})`, grade: '', seq: ev.length,
      }));
    });
    opening -= num(other.opening);
  }
  ev.sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);

  let prev = opening;
  const rows = [];
  ev.forEach(e => {
    if (from && e.date < from) { prev += e.inc - e.dec; return; }
    if (to && e.date > to) return;
    rows.push(e);
  });
  prev = round2(prev);
  let bal = prev;
  rows.forEach(r => { bal = round2(bal + r.inc - r.dec); r.balance = bal; r.side = balanceSide(kind, bal); });

  // الملخص
  const sum = { byGrade: {}, metersByGrade: {}, ship: 0, adjInc: 0, refund: 0, retValue: 0, retMeters: 0, discount: 0, payByAcc: {}, goods: 0, ret: 0, pay: 0, goodsMeters: 0, xInc: 0, xDec: 0 };
  rows.forEach(r => {
    if (r.other) { sum.xInc += r.inc; sum.xDec += r.dec; if (r.col === 'goods') sum.goods += r.inc; else sum.pay += r.dec; return; }
    if (r.col === 'goods') sum.goods += r.inc;
    if (r.col === 'ret') sum.ret += r.dec;
    if (r.col === 'pay') sum.pay += r.dec;
    if (r.cat === 'sale') {
      const g = r.grade || 'الكل';
      sum.byGrade[g] = (sum.byGrade[g] || 0) + r.inc;
      sum.metersByGrade[g] = (sum.metersByGrade[g] || 0) + r.meters;
      sum.goodsMeters += r.meters;
    }
    if (r.cat === 'ship') sum.ship += r.inc;
    if (r.cat === 'adjInc') sum.adjInc += r.inc;
    if (r.cat === 'refund') sum.refund += r.inc;
    if (r.cat === 'return') { sum.retValue += r.dec; sum.retMeters += r.meters; }
    if (r.cat === 'discount' || r.cat === 'adjDec') sum.discount += r.dec;
    if (r.cat === 'pay') sum.payByAcc[r.acc] = (sum.payByAcc[r.acc] || 0) + r.dec;
  });
  return { kind, isC, party, other, from, to, rows, prev, end: bal, sum };
}

/* ---------- عناوين الملخص (مشتركة بين الشاشة والصورة) ---------- */
function statementSummary(d) {
  const { sum, isC } = d;
  const sideTxt = v => { const s = balanceSide(d.kind, v); return s.side ? `${fmt(s.amount)} ${SIDE_LABEL[s.side]}` : 'خالص'; };
  const grades = isC ? GRADES : Object.keys(sum.byGrade);
  const debitSide = [['الرصيد السابق', sideTxt(d.prev)]]
    .concat(grades.map(g => [isC ? `مبيعات ${g}` : 'المشتريات', sum.byGrade[g] ? fmt(sum.byGrade[g]) : '-']))
    .concat([['شحن / مشال', sum.ship ? fmt(sum.ship) : '-'], ['طرود وأخرى (قيود)', sum.adjInc ? fmt(sum.adjInc) : '-'], ['رد مبلغ', sum.refund ? fmt(sum.refund) : '-']]);
  const accIds = [...new Set(accountsList().map(a => a.id).concat(Object.keys(sum.payByAcc)))];
  const creditSide = accIds.map(a => [`سداد ${accountName(a)}`, sum.payByAcc[a] ? fmt(sum.payByAcc[a]) : '-'])
    .concat([['مرتجعات', sum.retValue ? fmt(sum.retValue) : '-'], [isC ? 'خصم مسموح به' : 'خصومات', sum.discount ? fmt(sum.discount) : '-']]);
  const qty = (isC ? GRADES : Object.keys(sum.metersByGrade)).map(g => [isC ? `مبيعات ${g}` : 'المشتريات', sum.metersByGrade[g] ? fmt(sum.metersByGrade[g]) : '-'])
    .concat([['مرتجعات', sum.retMeters ? fmt(sum.retMeters) : '-'], [isC ? 'صافي الكمية المباعة' : 'صافي الكمية', fmt(round2(sum.goodsMeters - sum.retMeters))]]);
  if (d.other) {
    debitSide.push([isC ? 'دفعات ومرتجعات ليه' : 'سداد ومرتجعات منه', sum.xInc ? fmt(round2(sum.xInc)) : '-']);
    creditSide.push([isC ? 'بضاعة اشتريناها منه' : 'بضاعة بعناهاله', sum.xDec ? fmt(round2(sum.xDec)) : '-']);
  }
  const eb = balanceSide(d.kind, d.end);
  const endMoney = eb.side ? `${fmt(eb.amount)} ${db.settings.currency} ${SIDE_LABEL[eb.side]}` : 'خالص';
  return { debitSide, creditSide, qty, endTxt: sideTxt(d.end), endMoney, periodTxt: periodText(d) };
}

function periodText(d) {
  if (d.from && d.to) return `من ${fmtDate(d.from)} إلى ${fmtDate(d.to)}`;
  if (d.from) return `من ${fmtDate(d.from)} لحد النهارده`;
  if (d.to) return `لحد ${fmtDate(d.to)}`;
  return 'كل الحركات';
}

/* ---------- اللقب اللي بيتكتب قبل الاسم في كشف الحساب (العميل / الأستاذ / الحاج ...) ---------- */
const PARTY_TITLES = ['العميل', 'الأستاذ', 'الحاج', 'الحاجة', 'المهندس', 'الدكتور', 'المعلم', 'السادة'];
const partyTitle = (kind, p) => String((p && p.title) || '').trim() || (kind === 'customer' ? 'العميل' : 'المورد');

/* ---------- زرار التعديل جنب الحركة (على الشاشة بس، مش في الطباعة) ---------- */
function editCellMaker(on) {
  const seen = new Set();
  return r => {
    if (!on) return '';
    if (!r || !r.src || seen.has(r.src)) return '<td></td>';
    seen.add(r.src);
    return `<td class="sx-edit-td"><button type="button" class="btn btn-sm" data-src="${r.src}" title="تعديل">تعديل</button></td>`;
  };
}

/* ---------- HTML (الشاشة والطباعة) ---------- */
function statementHtml(d, opts = {}) {
  const E = !!opts.edit, ed = editCellMaker(E), th0 = E ? '<th></th>' : '', td0 = E ? '<td></td>' : '';
  const S = statementSummary(d);
  const cell = v => (v ? fmt(v) : '');
  const kv = rows => rows.map(([k, v]) => `<div class="sx-kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  const t = d.sum;
  return `<div class="sx">
    <div class="sx-head">
      <div><div class="sx-name">${esc(d.party.name || '')} <small>— ${d.isC ? 'عميل' : 'مورد'}</small></div>
        <div class="muted small">${esc(S.periodTxt)}${d.party.phone ? ` — <span dir="ltr">${esc(d.party.phone)}</span>` : ''}</div></div>
      <div class="sx-balance"><span>${d.to ? 'الرصيد في آخر الفترة' : 'الرصيد الحالي'}</span><b>${esc(S.endMoney)}</b></div>
    </div>
    <div class="sx-sum">
      <div class="sx-box sx-debit"><h4>عليه</h4>${kv(S.debitSide)}</div>
      <div class="sx-box sx-credit"><h4>منه</h4>${kv(S.creditSide)}</div>
      <div class="sx-box sx-qty"><h4>الكمية (متر)</h4>${kv(S.qty)}</div>
    </div>
    <div class="table-wrap"><table class="table compact sx-table">
      <thead>
        <tr class="sx-groups"><th colspan="5"></th><th colspan="3" class="g-goods">البضاعة</th><th colspan="3" class="g-ret">المرتجع</th><th class="g-pay"></th><th></th>${th0}</tr>
        <tr><th>التاريخ</th><th>رقم الإذن</th><th>البيان</th><th>الصنف</th><th>الدرجة</th>
          <th class="g-goods">متر</th><th class="g-goods">سعر</th><th class="g-goods">قيمة</th>
          <th class="g-ret">متر</th><th class="g-ret">سعر</th><th class="g-ret">قيمة</th>
          <th class="g-pay">دفعات</th><th>الرصيد</th>${th0}</tr>
      </thead>
      <tbody>
        ${d.prev || d.from ? `<tr class="sx-prev"><td></td><td></td><td>الرصيد السابق</td><td colspan="9"></td><td><b>${esc(S.debitSide[0][1])}</b></td>${td0}</tr>` : ''}
        ${d.rows.map(r => `<tr class="sx-${r.col}">
          <td>${fmtDate(r.date)}</td><td>${esc(r.ref)}</td><td>${esc(r.type)}</td><td>${esc(r.item)}</td><td>${esc(r.grade)}</td>
          ${r.col === 'goods' ? `<td>${cell(r.meters)}</td><td>${cell(r.price)}</td><td class="num">${cell(r.inc)}</td>` : '<td></td><td></td><td></td>'}
          ${r.col === 'ret' ? `<td>${cell(r.meters)}</td><td>${cell(r.price)}</td><td class="num">${cell(r.dec)}</td>` : '<td></td><td></td><td></td>'}
          <td class="num">${r.col === 'pay' ? cell(r.dec) : ''}</td>
          <td><b>${r.side.side ? `${fmt(r.side.amount)} <small class="side ${r.side.side}">${SIDE_LABEL[r.side.side]}</small>` : '<small class="muted">خالص</small>'}</b></td>${ed(r)}
        </tr>`).join('') || `<tr><td colspan="${E ? 14 : 13}" class="muted">مفيش حركات في الفترة دي</td></tr>`}
      </tbody>
      <tfoot><tr><td colspan="5"><b>الإجمالي</b></td>
        <td>${cell(round2(t.goodsMeters))}</td><td></td><td class="num">${cell(round2(t.goods))}</td>
        <td>${cell(round2(t.retMeters))}</td><td></td><td class="num">${cell(round2(t.ret))}</td>
        <td class="num">${cell(round2(t.pay))}</td><td><b>${esc(S.endTxt)}</b></td>${td0}</tr></tfoot>
    </table></div>
  </div>`;
}

/* ---------- الشاشة ---------- */
function openStatement(kind, id) {
  const isC = kind === 'customer';
  const p = byId(isC ? db.customers : db.suppliers, id);
  if (!p) return;
  const key = `${kind}:${id}`;
  const per = stmtPeriod[key] = stmtPeriod[key] || { from: '', to: '', merge: true };
  const other = linkedParty(kind, id);
  const data = () => statementData(kind, id, per.from, per.to, per.merge !== false);
  openModal(`كشف حساب: ${p.name}`, `
    <div class="toolbar sx-tools">
      <label class="inline-field">من <input type="date" id="sxFrom" value="${per.from}"></label>
      <label class="inline-field">إلى <input type="date" id="sxTo" value="${per.to}"></label>
      <button class="btn btn-sm" data-range="all">الكل</button>
      <button class="btn btn-sm" data-range="month">الشهر ده</button>
      <button class="btn btn-sm" data-range="3m">آخر 3 شهور</button>
      <button class="btn btn-sm" data-range="year">السنة دي</button>
      <span class="spacer"></span>
      ${other ? `<label class="inline-field sx-merge" title="${isC ? 'حسابه كمورد' : 'حسابه كعميل'}: ${esc(other.name)}"><input type="checkbox" id="sxMerge" ${per.merge !== false ? 'checked' : ''}> مع حسابه ك${isC ? 'مورد' : 'عميل'}</label>` : ''}
      ${can('parties') ? `<label class="inline-field">اللقب <input id="sxTitle" list="sxTitles" value="${esc(partyTitle(kind, p))}" size="8" aria-label="اللقب في كشف الحساب"></label>
      <datalist id="sxTitles">${PARTY_TITLES.concat(['المورد']).map(t => `<option value="${t}">`).join('')}</datalist>` : ''}
      <div class="seg" role="group" aria-label="شكل الكشف"><button type="button" class="btn btn-sm" data-mode="simple">مختصر</button><button type="button" class="btn btn-sm" data-mode="detail">تفصيلي</button></div>
    </div>
    <div id="sxBody"></div>
    <div class="form-actions">
      <button class="btn btn-wa" id="stmtWa">إرسال كشف الحساب واتساب</button>
      <button class="btn btn-primary" id="stmtPrint">طباعة</button>
      ${can('payments') ? '<button class="btn" id="stmtAdj">+ قيد مدين / دائن</button>' : ''}
      <button class="btn" data-close>إغلاق</button>
    </div>`, { xl: true });
  const draw = () => {
    $('#sxBody').innerHTML = stmtBodyHtml(data(), { edit: can('edit') });
    $$('.sx-tools [data-mode]').forEach(b => b.classList.toggle('btn-primary', b.dataset.mode === stmtMode()));
  };
  $$('.sx-tools [data-mode]').forEach(b => { b.onclick = () => { setStmtMode(b.dataset.mode); draw(); }; });
  // تغيير اللقب بيتحفظ للعميل ده
  if ($('#sxTitle')) $('#sxTitle').onchange = e => {
    const v = e.target.value.trim();
    if (v === partyTitle(kind, p)) return;
    p.title = v; saveDB(); toast('اتحفظ اللقب'); draw();
  };
  if ($('#sxMerge')) $('#sxMerge').onchange = e => { per.merge = e.target.checked; draw(); };
  draw();
  $('#sxFrom').onchange = e => { per.from = e.target.value; draw(); };
  $('#sxTo').onchange = e => { per.to = e.target.value; draw(); };
  $$('.sx-tools [data-range]').forEach(b => { b.onclick = () => {
    const t = todayISO(), dt = new Date(t);
    const r = b.dataset.range;
    if (r === 'all') { per.from = ''; per.to = ''; }
    if (r === 'month') { per.from = t.slice(0, 8) + '01'; per.to = ''; }
    if (r === 'year') { per.from = t.slice(0, 5) + '01-01'; per.to = ''; }
    if (r === '3m') { dt.setMonth(dt.getMonth() - 3); per.from = dt.toISOString().slice(0, 10); per.to = ''; }
    $('#sxFrom').value = per.from; $('#sxTo').value = per.to; draw();
  }; });
  // تعديل حركة من الكشف نفسه، وبعد الحفظ نرجع للكشف
  const back = () => openStatement(kind, id);
  $('#sxBody').onclick = e => {
    const b = e.target.closest('[data-src]'); if (!b) return;
    const [t, sid] = b.dataset.src.split(':');
    if (t === 'pay') { const pm = byId(db.payments, sid); openPaymentForm(pm ? pm.party : kind, sid, null, back); }
    if (t === 'adj') openAdjustmentForm(sid, { back });
    if (t === 'sale') openSaleForm(sid);
    if (t === 'purchase') openPurchaseForm(sid);
  };
  if ($('#stmtAdj')) $('#stmtAdj').onclick = () => openAdjustmentForm(null, { party: kind, partyId: id, back: () => openStatement(kind, id) });
  $('#stmtPrint').onclick = () => printHtml(`${stmtMode() === 'detail' ? printHeader(`<h2>كشف حساب</h2><p>${fmtDate(todayISO())}</p>`) : ''}${stmtBodyHtml(data())}`);
  $('#stmtWa').onclick = async () => {
    if (!p.phone) toast('مفيش رقم تليفون مسجل — اختار الرقم من واتساب', 'error');
    const d = data();
    let sent = false;
    try { sent = await shareImageBlob(await stmtImageBlob(d), `كشف-حساب-${p.name}.png`, p.phone, `كشف حساب: ${p.name} — ${db.settings.shopName}`); }
    catch (e) { console.error(e); }
    if (sent) return;
    if (window.AndroidBridge) toast('عشان كشف الحساب يتبعت صورة نزّل النسخة الجديدة من التطبيق — اتبعت كلام المرة دي');
    openWhatsApp(p.phone, statementText(d));
  };
}

// نسخة كلام (للتطبيق القديم)
function statementText(d) {
  const S = statementSummary(d);
  const cur = db.settings.currency;
  const pick = rows => rows.filter(([, v]) => v !== '-').map(([k, v]) => `${k}: ${v}`);
  return [`*${db.settings.shopName}*`, `كشف حساب: ${d.party.name}`, S.periodTxt, '', ...pick(S.debitSide), ...pick(S.creditSide), '',
    `*${d.to ? 'الرصيد في آخر الفترة' : 'الرصيد الحالي'}: ${S.endMoney}*`,
    d.isC && d.end > 0 ? 'برجاء التكرم بسداد المستحق. شكراً لحضرتك 🌹' : ''].filter(x => x !== '').join('\n');
}

/* =====================================================
   كشف الحساب كصورة (للواتساب)
   ===================================================== */
const STMT_IMG_ROWS = 30; // لو الحركات أكتر، الأقدم بيتجمع في "الرصيد السابق" في الصورة بس

function drawStatementImage(ctx, d) {
  const W = 1500, PAD = 40, R = W - PAD;
  const C = INV_IMG;
  const s = db.settings;
  const font = invImgFont();
  const F = (size, bold) => `${bold ? '700' : '400'} ${size}px ${font}`;
  const text = (str, x, yy, { size = 17, bold = false, color = C.text, align = 'right' } = {}) => {
    ctx.font = F(size, bold); ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(String(str), x, yy);
  };
  const box = (x, yy, w, h, fill, stroke) => {
    ctx.fillStyle = fill; ctx.fillRect(x, yy, w, h);
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, h - 1); }
  };
  ctx.direction = 'rtl';
  const S = statementSummary(d);
  const GREEN = '#e6f2e2', RED = '#fbe6e4', BLUE = '#e3eef8', GREEN_T = '#2f6b2a', RED_T = '#a3342b', BLUE_T = '#1f5b8f';

  // الصورة بتعرض آخر STMT_IMG_ROWS حركة، واللي قبلهم بيدخل في الرصيد السابق
  const hidden = Math.max(0, d.rows.length - STMT_IMG_ROWS);
  const rows = d.rows.slice(hidden);
  const prevBal = hidden ? d.rows[hidden - 1].balance : d.prev;
  const sideTxt = v => { const x = balanceSide(d.kind, v); return x.side ? `${fmt(x.amount)} ${SIDE_LABEL[x.side]}` : 'خالص'; };

  // الرأس
  let y = PAD + 40;
  const info = [s.phone, s.address].filter(Boolean).join(' — ');
  if (SHOP_LOGO) {
    const LH = 210, top = PAD;
    drawShopLogo(ctx, R, top, LH);
    text('كشف حساب', PAD, top + 84, { size: 34, bold: true, align: 'left' });
    text(`${S.periodTxt} — طُبع ${fmtDate(todayISO())}`, PAD, top + 122, { size: 19, color: C.muted, align: 'left' });
    if (info) text(info, PAD, top + 156, { size: 18, color: C.muted, align: 'left' });
    y = top + LH - 4;
  } else {
    text(s.shopName || '', R, y, { size: 38, bold: true, color: C.primary });
    text('كشف حساب', PAD, y, { size: 32, bold: true, align: 'left' });
    y += 34;
    if (info) text(info, R, y, { size: 19, color: C.muted });
    text(`${S.periodTxt} — طُبع ${fmtDate(todayISO())}`, PAD, y, { size: 19, color: C.muted, align: 'left' });
  }
  y += 22; box(PAD, y, W - 2 * PAD, 4, C.primary);
  y += 24;

  // شريط اسم العميل والرصيد
  const wmTop = y;
  box(PAD, y, W - 2 * PAD, 78, C.soft);
  box(PAD, y, 420, 78, C.primary);
  text(`${d.party.name || ''} — ${d.isC ? 'عميل' : 'مورد'}`, R - 20, y + 50, { size: 28, bold: true });
  text(d.to ? 'الرصيد في آخر الفترة' : 'الرصيد الحالي', PAD + 400, y + 30, { size: 17, color: '#f3dbe4' });
  text(S.endMoney, PAD + 400, y + 62, { size: 28, bold: true, color: '#ffffff' });
  y += 100;

  // صناديق الملخص: عليه | منه | الكمية
  const gap = 18, bw = (W - 2 * PAD - 2 * gap) / 3;
  const lists = [['عليه', S.debitSide, GREEN, GREEN_T], ['منه', S.creditSide, BLUE, BLUE_T], ['الكمية (متر)', S.qty, '#f4f1ec', C.text]];
  const rowsN = Math.max(...lists.map(l => l[1].length));
  const bh = 48 + rowsN * 34 + 12;
  lists.forEach(([title, list, fill, tc], k) => {
    const xR = R - k * (bw + gap), xL = xR - bw;
    box(xL, y, bw, bh, '#ffffff', C.line);
    box(xL, y, bw, 42, fill);
    text(title, xR - 16, y + 29, { size: 19, bold: true, color: tc });
    list.forEach(([key, val], i) => {
      const yy = y + 42 + 30 + i * 34;
      text(key, xR - 16, yy, { size: 17, color: C.muted });
      text(val, xL + 16, yy, { size: 18, bold: val !== '-', align: 'left', color: val === '-' ? C.muted : C.text });
      if (i < list.length - 1) { ctx.fillStyle = '#f0ece6'; ctx.fillRect(xL + 12, yy + 12, bw - 24, 1); }
    });
  });
  y += bh + 26;

  // الجدول
  // الأعمدة من اليمين للشمال: [عنوان، عرض، محاذاة]
  const cols = [['التاريخ', 118], ['رقم الإذن', 84], ['البيان', 150], ['الصنف', 250], ['الدرجة', 66],
    ['متر', 82, 'g'], ['سعر', 66, 'g'], ['قيمة', 118, 'g'], ['متر', 72, 'r'], ['سعر', 62, 'r'], ['قيمة', 106, 'r'], ['دفعات', 116, 'p'], ['الرصيد', 0]];
  let x = R;
  cols.forEach(c => { c.xR = x; x -= c[1]; c.xL = x; });
  const last = cols[cols.length - 1]; last.xL = PAD; last[1] = last.xR - PAD;
  const tint = { g: GREEN, r: RED, p: BLUE };
  const tintT = { g: GREEN_T, r: RED_T, p: BLUE_T };
  // عناوين المجموعات
  const span = (a, b) => [cols[b].xL, cols[a].xR];
  [['البضاعة', 5, 7, 'g'], ['المرتجع', 8, 10, 'r'], ['', 11, 11, 'p']].forEach(([t, a, b, k]) => {
    const [l, r2] = span(a, b);
    box(l, y, r2 - l, 34, tint[k]);
    if (t) text(t, (l + r2) / 2, y + 24, { size: 17, bold: true, color: tintT[k], align: 'center' });
  });
  y += 34;
  box(PAD, y, W - 2 * PAD, 40, C.soft);
  cols.forEach(c => {
    if (c[2]) box(c.xL, y, c.xR - c.xL, 40, tint[c[2]]);
    text(c[0], (c.xL + c.xR) / 2, y + 27, { size: 16, bold: true, align: 'center', color: c[2] ? tintT[c[2]] : C.text });
  });
  y += 40;

  const cellTxt = (c, str, yy, opt = {}) => {
    ctx.font = F(opt.size || 16, opt.bold);
    let t = String(str);
    const max = c.xR - c.xL - 12;
    while (t.length > 1 && ctx.measureText(t).width > max) t = t.slice(0, -2) + '…';
    text(t, opt.align === 'right' ? c.xR - 6 : (c.xL + c.xR) / 2, yy, Object.assign({ align: 'center' }, opt));
  };
  const rowH = 36;
  let zebra = false;
  const line = (draw, fill) => {
    if (fill) box(PAD, y, W - 2 * PAD, rowH, fill);
    else if (zebra) box(PAD, y, W - 2 * PAD, rowH, '#fbfaf8');
    zebra = !zebra;
    draw(y + 24);
    ctx.fillStyle = '#eee8e1'; ctx.fillRect(PAD, y + rowH - 1, W - 2 * PAD, 1);
    y += rowH;
  };
  if (prevBal || d.from || hidden) line(yy => {
    cellTxt(cols[2], hidden ? `الرصيد السابق (${hidden} حركة قبل كده)` : 'الرصيد السابق', yy, { align: 'right', bold: true, color: C.muted });
    cellTxt(last, sideTxt(prevBal), yy, { bold: true, color: C.muted });
  }, '#f6f3ee');
  if (!rows.length) line(yy => cellTxt(cols[3], 'مفيش حركات في الفترة دي', yy, { color: C.muted }));
  rows.forEach(r => line(yy => {
    cellTxt(cols[0], fmtDate(r.date), yy, { color: C.muted, size: 15 });
    cellTxt(cols[1], r.ref, yy);
    cellTxt(cols[2], r.type, yy, { align: 'right', bold: true, color: r.col === 'ret' ? RED_T : r.col === 'pay' ? BLUE_T : C.text });
    cellTxt(cols[3], r.item, yy, { align: 'right' });
    cellTxt(cols[4], r.grade, yy);
    if (r.col === 'goods') {
      if (r.meters) cellTxt(cols[5], fmt(r.meters), yy);
      if (r.price) cellTxt(cols[6], fmt(r.price), yy);
      cellTxt(cols[7], fmt(r.inc), yy, { bold: true });
    }
    if (r.col === 'ret') {
      cellTxt(cols[8], fmt(r.meters), yy); cellTxt(cols[9], fmt(r.price), yy);
      cellTxt(cols[10], fmt(r.dec), yy, { bold: true, color: RED_T });
    }
    if (r.col === 'pay') cellTxt(cols[11], fmt(r.dec), yy, { bold: true, color: BLUE_T });
    cellTxt(last, sideTxt(r.balance), yy, { bold: true });
  }));
  // الإجمالي
  const t = d.sum;
  line(yy => {
    cellTxt(cols[2], 'الإجمالي', yy, { align: 'right', bold: true });
    cellTxt(cols[5], fmt(round2(t.goodsMeters)), yy, { bold: true });
    cellTxt(cols[7], fmt(round2(t.goods)), yy, { bold: true });
    cellTxt(cols[8], t.retMeters ? fmt(round2(t.retMeters)) : '', yy, { bold: true });
    cellTxt(cols[10], t.ret ? fmt(round2(t.ret)) : '', yy, { bold: true, color: RED_T });
    cellTxt(cols[11], t.pay ? fmt(round2(t.pay)) : '', yy, { bold: true, color: BLUE_T });
    cellTxt(last, S.endTxt, yy, { bold: true, color: C.primary });
  }, C.soft);
  drawWatermark(ctx, PAD, wmTop, W - PAD, y, font, 0.2);

  y += 30;
  if (d.isC && d.end > 0) { y += 10; text('برجاء التكرم بسداد المستحق. شكراً لحضرتك', R, y, { size: 19, color: C.muted }); }
  if (s.invoiceNote) { y += 32; text(s.invoiceNote, R, y, { size: 17, color: C.muted }); }
  return y + PAD;
}

const statementImageBlob = d => canvasBlob(1500, ctx => drawStatementImage(ctx, d));


/* =====================================================
   الشكل المختصر: م | التاريخ | البيان | عدد الأمتار | السعر | مدين (عليه) | دائن (سداد) | الرصيد
   ===================================================== */
function simpleDesc(r) {
  if (r.cat === 'sale') return r.item + (r.grade && r.grade !== 'أولى' ? ` (${r.grade})` : '');
  if (r.cat === 'return') return `مرتجع: ${r.item}${r.grade && r.grade !== 'أولى' ? ` (${r.grade})` : ''}`;
  if (r.cat === 'xsale' || r.cat === 'xreturn') return `${r.type}: ${r.item}`;
  if (r.cat === 'pay') return r.item || r.type;
  if (r.cat === 'xpay') return `${r.type} — ${r.item}`;
  return r.type + (r.item ? ` — ${r.item}` : '');
}

function statementSimpleRows(d) {
  return d.rows.map(r => ({
    date: r.date, desc: simpleDesc(r),
    meters: ['sale', 'return', 'xsale', 'xreturn'].includes(r.cat) ? r.meters : 0,
    price: ['sale', 'return', 'xsale', 'xreturn'].includes(r.cat) ? r.price : 0,
    // للعميل: مدين = اللي عليه، دائن = اللي سدده. للمورد بالعكس
    debit: d.isC ? r.inc : r.dec, credit: d.isC ? r.dec : r.inc, balance: r.balance, side: r.side, src: r.src,
  }));
}

const simpleHeads = d => (d.other ? ['مدين (عليه)', 'دائن (ليه)'] : d.isC ? ['مدين (عليه)', 'دائن (سداد)'] : ['مدين (سداد)', 'دائن (ليه)']);
const balTxt = (kind, v) => { const x = balanceSide(kind, v); return x.side ? `${fmt(x.amount)} ${SIDE_LABEL[x.side]}` : 'خالص'; };

function statementSimpleHtml(d, opts = {}) {
  const E = !!opts.edit, ed = editCellMaker(E), th0 = E ? '<th></th>' : '', td0 = E ? '<td></td>' : '';
  const rows = statementSimpleRows(d);
  const [hD, hC] = simpleHeads(d);
  const cell = v => (v ? fmt(v) : '-');
  const totD = rows.reduce((a, r) => a + r.debit, 0), totC = rows.reduce((a, r) => a + r.credit, 0);
  const S = statementSummary(d);
  return `<div class="ss">
    <div class="ss-top"><span>${esc(S.periodTxt)} — ${fmtDate(todayISO())}</span><img class="ss-logo" src="${SHOP_LOGO_SRC}" alt="${esc(db.settings.shopName || '')}" onerror="this.outerHTML='<b>'+this.alt.replace(/</g,'&lt;')+'</b>'"></div>
    <div class="ss-title"><div class="ss-title-row"><span>${esc(partyTitle(d.kind, d.party))}</span><span class="ss-name">${esc(d.party.name || '')}</span><span></span></div></div>
    <div class="table-wrap"><table class="table compact ss-table">
      <thead><tr><th>م</th><th>التاريخ</th><th>البيان</th><th>عدد الأمتار</th><th>السعر</th><th>${hD}</th><th>${hC}</th><th>الرصيد</th>${th0}</tr></thead>
      <tbody>
        <tr class="ss-open"><td>0</td><td></td><td>رصيد أول المدة</td><td>-</td><td>-</td><td>-</td><td>-</td><td>${esc(balTxt(d.kind, d.prev))}</td>${td0}</tr>
        ${rows.map((r, i) => `<tr><td class="ss-n">${i + 1}</td><td>${fmtDate(r.date)}</td><td class="ss-desc">${esc(r.desc)}</td>
          <td>${r.meters ? fmt(r.meters) : ''}</td><td>${r.price ? fmt(r.price) : ''}</td>
          <td>${cell(r.debit)}</td><td class="ss-credit">${r.credit ? fmt(r.credit) : ''}</td><td class="ss-bal">${esc(balTxt(d.kind, r.balance))}</td>${ed(r)}</tr>`).join('')}
      </tbody>
      <tfoot><tr><td></td><td></td><td>الإجمالي</td><td></td><td></td><td>${fmt(round2(totD))}</td><td class="ss-credit">${fmt(round2(totC))}</td><td>${esc(balTxt(d.kind, d.end))}</td>${td0}</tr></tfoot>
    </table></div>
    <p class="ss-end">${d.to ? 'الرصيد في آخر الفترة' : 'الرصيد الحالي'}: <b>${esc(S.endMoney)}</b></p>
  </div>`;
}

function drawStatementSimple(ctx, d) {
  const W = 1320, PAD = 36, R = W - PAD;
  const C = INV_IMG;
  const font = invImgFont();
  const F = (size, bold) => `${bold ? '700' : '400'} ${size}px ${font}`;
  const text = (str, x, yy, { size = 19, bold = false, color = C.text, align = 'center' } = {}) => {
    ctx.font = F(size, bold); ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(String(str), x, yy);
  };
  const YELLOW = '#fcd96b', GRAY = '#c9c9c9', RED = '#d61f1f', GRID = '#3b3b3b';
  ctx.direction = 'rtl';
  const s = db.settings;
  const S = statementSummary(d);
  const all = statementSimpleRows(d);
  const hidden = Math.max(0, all.length - 40);
  const rows = all.slice(hidden);
  const prev = hidden ? all[hidden - 1].balance : d.prev;
  const [hD, hC] = simpleHeads(d);

  let y = PAD;
  // اللوجو (أو اسم المحل) على الشمال، والفترة والتاريخ على اليمين
  if (SHOP_LOGO) {
    const LH = 200;
    drawShopLogo(ctx, PAD, y, LH, 'left');
    text(`${S.periodTxt} — ${fmtDate(todayISO())}`, R, y + LH - 8, { size: 17, color: C.muted, align: 'right' });
    y += LH + 14;
  } else {
    text(s.shopName || '', PAD, y + 22, { size: 22, bold: true, color: C.primary, align: 'left' });
    text(`${S.periodTxt} — ${fmtDate(todayISO())}`, R, y + 22, { size: 17, color: C.muted, align: 'right' });
    y += 40;
  }
  // الشريط الأصفر باسم العميل
  const wmTop = y;
  ctx.fillStyle = YELLOW; ctx.fillRect(PAD, y, W - 2 * PAD, 76);
  ctx.strokeStyle = GRID; ctx.lineWidth = 2; ctx.strokeRect(PAD, y, W - 2 * PAD, 76);
  // اللقب في أقصى اليمين، واسم العميل في النص
  text(partyTitle(d.kind, d.party), R - 28, y + 50, { size: 30, bold: true, align: 'right' });
  text(d.party.name || '', W / 2, y + 50, { size: 34, bold: true, align: 'center' });
  y += 76;

  // الأعمدة من اليمين: م | التاريخ | البيان | عدد الأمتار | السعر | مدين | دائن | الرصيد
  const widths = [54, 150, 0, 112, 96, 150, 150, 160];
  const fixed = widths.reduce((a, w) => a + w, 0);
  widths[2] = W - 2 * PAD - fixed;
  const cols = [];
  let x = R;
  widths.forEach(w => { cols.push({ xR: x, xL: x - w }); x -= w; });
  const mid = c => (c.xL + c.xR) / 2;
  const grid = (yTop, h) => {
    ctx.strokeStyle = GRID; ctx.lineWidth = 1;
    ctx.strokeRect(PAD + 0.5, yTop + 0.5, W - 2 * PAD - 1, h);
    cols.slice(1).forEach(c => { ctx.beginPath(); ctx.moveTo(c.xR + 0.5, yTop); ctx.lineTo(c.xR + 0.5, yTop + h); ctx.stroke(); });
  };
  const fit = (str, c, size, bold) => {
    ctx.font = F(size, bold);
    let t = String(str);
    while (t.length > 1 && ctx.measureText(t).width > c.xR - c.xL - 14) t = t.slice(0, -2) + '…';
    return t;
  };

  // العناوين
  const hh = 64;
  ctx.fillStyle = GRAY; ctx.fillRect(PAD, y, W - 2 * PAD, hh);
  ['م', 'التاريخ', 'البيان', 'عدد الأمتار', 'السعر', hD, hC, 'الرصيد'].forEach((t, i) => text(fit(t, cols[i], 20, true), mid(cols[i]), y + 40, { size: i === 7 ? 24 : 20, bold: true }));
  grid(y, hh); y += hh;

  const rh = 54;
  // رصيد أول المدة
  ctx.fillStyle = GRAY; ctx.fillRect(PAD, y, W - 2 * PAD, rh);
  text('0', mid(cols[0]), y + 35, { bold: true });
  text(hidden ? `رصيد أول المدة (+${hidden} حركة)` : 'رصيد أول المدة', mid(cols[2]), y + 35, { size: 21, bold: true });
  [3, 4, 5, 6].forEach(i => text('-', mid(cols[i]), y + 35));
  text(balTxt(d.kind, prev), mid(cols[7]), y + 35, { bold: true });
  grid(y, rh); y += rh;

  rows.forEach((r, i) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(PAD, y, W - 2 * PAD, rh);
    ctx.fillStyle = '#d9d9d9'; ctx.fillRect(cols[0].xL, y, cols[0].xR - cols[0].xL, rh);
    const yy = y + 35;
    text(hidden + i + 1, mid(cols[0]), yy, { size: 17 });
    text(fmtDate(r.date), mid(cols[1]), yy, { bold: true });
    text(fit(r.desc, cols[2], 20, true), mid(cols[2]), yy, { size: 20, bold: true });
    if (r.meters) text(fmt(r.meters), mid(cols[3]), yy, { bold: true });
    if (r.price) text(fmt(r.price), mid(cols[4]), yy, { bold: true });
    text(r.debit ? fmt(r.debit) : '-', mid(cols[5]), yy, { bold: true });
    if (r.credit) text(fmt(r.credit), mid(cols[6]), yy, { bold: true, color: RED });
    text(balTxt(d.kind, r.balance), mid(cols[7]), yy, { bold: true });
    grid(y, rh); y += rh;
  });
  // الإجمالي
  const totD = all.slice(hidden).reduce((a, r) => a + r.debit, 0), totC = all.slice(hidden).reduce((a, r) => a + r.credit, 0);
  ctx.fillStyle = GRAY; ctx.fillRect(PAD, y, W - 2 * PAD, rh);
  text('الإجمالي', mid(cols[2]), y + 35, { size: 21, bold: true });
  text(fmt(round2(totD)), mid(cols[5]), y + 35, { bold: true });
  text(fmt(round2(totC)), mid(cols[6]), y + 35, { bold: true, color: RED });
  text(balTxt(d.kind, d.end), mid(cols[7]), y + 35, { bold: true });
  grid(y, rh); y += rh;

  // الرصيد النهائي
  y += 20;
  ctx.fillStyle = YELLOW; ctx.fillRect(PAD, y, W - 2 * PAD, 64);
  ctx.strokeStyle = GRID; ctx.lineWidth = 2; ctx.strokeRect(PAD, y, W - 2 * PAD, 64);
  text(d.to ? 'الرصيد في آخر الفترة' : 'الرصيد الحالي', R - 20, y + 42, { size: 24, bold: true, align: 'right' });
  text(S.endMoney, PAD + 20, y + 42, { size: 28, bold: true, align: 'left' });
  y += 64;
  drawWatermark(ctx, PAD, wmTop, W - PAD, y, font);
  if (d.isC && d.end > 0) { y += 36; text('برجاء التكرم بسداد المستحق. شكراً لحضرتك', R, y, { size: 18, color: C.muted, align: 'right' }); }
  return y + PAD;
}

const statementSimpleImageBlob = d => canvasBlob(1320, ctx => drawStatementSimple(ctx, d));
