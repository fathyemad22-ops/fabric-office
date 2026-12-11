/* =====================================================
   حساب سريع: ناس بناخد منهم أو بنديهم حاجة من غير ما نفتحلهم حساب عميل أو مورد.
   type: 'buy' (اشترينا) | 'sell' (بعنا)
   amount: المبلغ (بيتكتب بالإيد، أو بيتحسب من الأصناف لو اتكتبت — الأصناف اختيارية)
   paid: اتدفع/اتقبض ولا لسه — الفلوس بتدخل/تخرج من الخزنة بس لما يتدفع
   ===================================================== */
const quickState = { filter: 'all', month: '' };
const quickLinesTotal = q => round2((q.lines || []).reduce((a, l) => a + num(l.meters) * num(l.price), 0) + num(q.extra));
const quickTotal = q => (q.amount !== undefined && q.amount !== '' && q.amount !== null) ? round2(q.amount) : quickLinesTotal(q);
const quickPaid = q => q.paid !== false;
const quickIsCash = q => q.type === 'out' || q.type === 'in'; // فلوس خرجت/دخلت من غير بيع وشرا
const quickIn = q => q.type === 'sell' || q.type === 'in';    // بتدخل الخزنة
const QUICK_TYPES = {
  buy: { badge: '<span class="badge warn">اشترينا</span>', title: 'اشترينا', who: 'اشترينا من' },
  sell: { badge: '<span class="badge ok">بعنا</span>', title: 'بعنا', who: 'بعنا لـ' },
  out: { badge: '<span class="badge danger">خرج</span>', title: 'فلوس خرجت', who: 'خرجت لـ' },
  in: { badge: '<span class="badge ok">دخل</span>', title: 'فلوس دخلت', who: 'دخلت من' },
};
const quickCan = () => can('sales') || can('purchases') || can('payments');
const quickWord = (q, paid) => q.type === 'out' ? 'خرج' : q.type === 'in' ? 'دخل' : q.type === 'buy' ? (paid ? 'دفعنا' : 'لسه مدفعناش') : (paid ? 'قبضنا' : 'لسه مقبضناش');

function renderQuick(view) {
  if (!quickState.month) quickState.month = todayISO().slice(0, 7);
  const m = quickState.month;
  const inMonth = db.quick.filter(q => q.date.startsWith(m));
  const sum = arr => arr.reduce((a, q) => a + quickTotal(q), 0);
  const buyT = sum(inMonth.filter(q => q.type === 'buy'));
  const sellT = sum(inMonth.filter(q => q.type === 'sell'));
  const outT = sum(inMonth.filter(q => q.type === 'out'));
  const inT = sum(inMonth.filter(q => q.type === 'in'));
  // اللي لسه متدفعش بيظهر من كل الشهور
  const unpaid = db.quick.filter(q => !quickPaid(q));
  const unBuy = sum(unpaid.filter(q => q.type === 'buy')), unSell = sum(unpaid.filter(q => q.type === 'sell'));
  const f = quickState.filter;
  const list = (f === 'unpaid' ? unpaid : inMonth.filter(q => f === 'all' || q.type === f))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const editable = can('edit');
  const details = q => [
    q.note ? `<div>${esc(q.note)}</div>` : '',
    (q.lines || []).map(l => `<div class="muted">${esc(l.name)}${num(l.meters) ? ` — ${fmt(l.meters)} م × ${fmt(l.price)}` : ''}</div>`).join(''),
    num(q.extra) ? `<div class="muted">${esc(q.extraNote || 'مبلغ إضافي')}: ${fmt(q.extra)}</div>` : ''].join('') || '<span class="muted">—</span>';
  view.innerHTML = `
    <div class="toolbar">
      <button class="btn btn-primary" id="qBuy">+ اشترينا من حد</button>
      <button class="btn btn-primary" id="qSell">+ بعنا لحد</button>
      <button class="btn" id="qOut">+ فلوس خرجت لحد</button>
      <button class="btn" id="qIn">+ فلوس دخلت من حد</button>
      <span class="spacer"></span>
      <label class="small">الشهر <input type="month" id="qMonth" value="${esc(m)}"></label>
    </div>
    <div class="chips" id="qTabs">
      <button class="chip ${f === 'all' ? 'active' : ''}" data-f="all">الكل (${inMonth.length})</button>
      <button class="chip ${f === 'buy' ? 'active' : ''}" data-f="buy">اشترينا: ${money(buyT)}</button>
      <button class="chip ${f === 'sell' ? 'active' : ''}" data-f="sell">بعنا: ${money(sellT)}</button>
      <button class="chip ${f === 'out' ? 'active' : ''}" data-f="out">خرج: ${money(outT)}</button>
      <button class="chip ${f === 'in' ? 'active' : ''}" data-f="in">دخل: ${money(inT)}</button>
      <button class="chip ${f === 'unpaid' ? 'active' : ''}" data-f="unpaid">لسه متدفعش (${unpaid.length})</button>
    </div>
    ${unpaid.length ? `<p class="small">${unBuy ? `علينا لسه ندفع: <b class="text-danger">${money(unBuy)}</b>` : ''}${unBuy && unSell ? ' — ' : ''}${unSell ? `لينا لسه نقبض: <b class="text-accent">${money(unSell)}</b>` : ''}</p>` : ''}
    <div id="qList">${list.length ? `
      <div class="table-wrap card"><table class="table">
        <thead><tr><th>التاريخ</th><th>النوع</th><th>الاسم</th><th>البيان</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead>
        <tbody>${list.map(q => `<tr>
          <td>${fmtDate(q.date)}${q.createdBy && Backend.isOnline() ? `<div class="muted small">${esc(q.createdBy)}</div>` : ''}</td>
          <td>${(QUICK_TYPES[q.type] || QUICK_TYPES.buy).badge}</td>
          <td><b>${esc(q.name)}</b>${q.phone ? `<div class="muted small" dir="ltr">${esc(q.phone)}</div>` : ''}</td>
          <td class="small">${details(q)}</td>
          <td><b>${money(quickTotal(q))}</b></td>
          <td class="small">${quickPaid(q)
            ? `${quickIsCash(q) ? '' : `<span class="badge ok">${quickWord(q, true)}</span>`}<div class="muted">${quickIn(q) ? 'في' : 'من'} ${esc(accountName(q.accountId || 'cash'))}${q.paidDate && q.paidDate !== q.date ? ` — ${fmtDate(q.paidDate)}` : ''}</div>`
            : `<span class="badge danger">${quickWord(q, false)}</span>${quickCan() ? `<div><button class="btn btn-sm btn-primary" data-pay="${q.id}">${q.type === 'buy' ? 'دفعنا دلوقتي' : 'قبضنا دلوقتي'}</button></div>` : ''}`}</td>
          <td class="actions">${q.phone ? `<button class="btn btn-sm btn-wa" data-wa="${q.id}">واتساب</button>` : ''}${editable ? `<button class="btn btn-sm" data-edit="${q.id}">تعديل</button><button class="btn btn-sm btn-ghost-danger" data-del="${q.id}">حذف</button>` : ''}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : emptyState(f === 'unpaid' ? 'مفيش حاجة متأخرة — كله خالص 👌' : 'مفيش حساب سريع في الشهر ده. استخدمه للناس اللي بتاخد منهم أو تديهم حاجة من غير ما تفتحلهم حساب.')}</div>
    <p class="muted summary">💡 الحساب السريع مش بيأثر على المخزن. الفلوس بتتسجل في الخزنة لما تختار "${'دفعنا'}" أو "${'قبضنا'}".</p>`;
  $('#qBuy').onclick = () => openQuickForm('buy');
  $('#qSell').onclick = () => openQuickForm('sell');
  $('#qOut').onclick = () => openQuickForm('out');
  $('#qIn').onclick = () => openQuickForm('in');
  $('#qMonth').onchange = e => { quickState.month = e.target.value || todayISO().slice(0, 7); render(); };
  $('#qTabs').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { quickState.filter = b.dataset.f; render(); } };
  $('#qList').onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    const q = byId(db.quick, t.dataset.edit || t.dataset.del || t.dataset.wa || t.dataset.pay); if (!q) return;
    if (t.dataset.wa) openWhatsApp(q.phone, quickText(q));
    if (t.dataset.pay) openQuickPay(q);
    if (t.dataset.edit) openQuickForm(q.type, q.id);
    if (t.dataset.del && await confirmDialog(`حذف الحساب السريع "${q.name}" بمبلغ ${fmt(quickTotal(q))}؟`)) {
      db.quick = db.quick.filter(x => x.id !== q.id); saveDB(); toast('تم الحذف'); render();
    }
  };
}

// تسجيل الدفع/القبض لحساب سريع كان لسه متدفعش
function openQuickPay(q) {
  const isBuy = q.type === 'buy';
  openModal(isBuy ? `دفعنا لـ ${q.name}` : `قبضنا من ${q.name}`, `
    <form id="qpForm" class="form-grid">
      <p class="field-full">المبلغ: <b>${money(quickTotal(q))}</b></p>
      ${field('التاريخ', 'date', todayISO(), { type: 'date', required: true })}
      ${accountSelectHtml('accountId', 'cash', isBuy ? 'دفعنا من' : 'قبضنا في')}
      <div class="form-actions field-full"><button class="btn btn-primary" type="submit">تمام</button><button class="btn" type="button" data-close>إلغاء</button></div>
    </form>`);
  $('#qpForm').onsubmit = e => {
    e.preventDefault();
    const d = formData(e.target);
    Object.assign(q, { paid: true, accountId: d.accountId, paidDate: d.date });
    saveDB(); closeModal(); toast('تم'); render();
  };
}

function quickText(q) {
  const cur = db.settings.currency;
  const paid = quickPaid(q);
  if (quickIsCash(q)) return [`*${db.settings.shopName}*`, q.type === 'out' ? `سلّمنا لـ: ${q.name}` : `استلمنا من: ${q.name}`, fmtDate(q.date), '',
    q.note || '', `*المبلغ: ${fmt(quickTotal(q))} ${cur}*`].filter(x => x !== '').join('\n');
  return [`*${db.settings.shopName}*`, q.type === 'buy' ? `استلمنا من: ${q.name}` : `بيان: ${q.name}`, fmtDate(q.date), '',
    q.note || '',
    ...(q.lines || []).map(l => `${l.name}${num(l.meters) ? `: ${fmt(l.meters)} م × ${fmt(l.price)} = ${fmt(num(l.meters) * num(l.price))}` : ''}`),
    num(q.extra) ? `${q.extraNote || 'مبلغ إضافي'}: ${fmt(q.extra)}` : '', '',
    `*المبلغ: ${fmt(quickTotal(q))} ${cur}*`,
    q.type === 'buy' ? (paid ? 'تم الدفع ✅' : 'هيتدفع قريب إن شاء الله') : (paid ? 'تم الاستلام ✅' : 'برجاء السداد، وشكراً لحضرتك 🌹')]
    .filter((x, k, a) => x !== '' || (k > 0 && a[k - 1] !== '')).join('\n');
}

function openQuickForm(type, id) {
  if (!quickCan()) return toast('مش مسموحلك', 'error');
  const old = id ? byId(db.quick, id) : null;
  const q = old || { type, date: todayISO(), name: '', phone: '', lines: [], amount: '', accountId: 'cash', note: '', paid: true };
  const isBuy = q.type === 'buy';
  const isCash = quickIsCash(q);
  const T = QUICK_TYPES[q.type] || QUICK_TYPES.buy;
  let lines = (q.lines || []).map(l => ({ ...l }));
  const amount0 = old ? quickTotal(old) : '';
  const paid0 = quickPaid(q);
  const names = [...new Set([...db.quick.map(x => x.name), ...db.customers.map(c => c.name), ...db.suppliers.map(s => s.name)].filter(Boolean))];
  openModal(old ? 'تعديل حساب سريع' : `حساب سريع — ${T.title}`, `
    <form id="qForm" class="form-grid">
      <label class="field"><span>${T.who} <b class="req">*</b></span><input name="name" list="qNames" value="${esc(q.name)}" required autocomplete="off" placeholder="اكتب الاسم"></label>
      <datalist id="qNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      ${field('المبلغ', 'amount', amount0, { type: 'number', required: true, attrs: 'step="any" min="0.01" inputmode="decimal"' })}
      ${field('البيان (اختياري)', 'note', q.note, { attrs: `placeholder="${isCash ? 'مثلاً: سلفة' : 'مثلاً: 3 توب قطن'}"` })}
      ${field('التاريخ', 'date', q.date, { type: 'date', required: true })}
      <fieldset class="field-full side-pick" ${isCash ? 'hidden' : ''}>
        <legend>الفلوس</legend>
        <label><input type="radio" name="paid" value="1" ${paid0 ? 'checked' : ''}> ${quickWord(q, true)}</label>
        <label><input type="radio" name="paid" value="0" ${paid0 ? '' : 'checked'}> ${quickWord(q, false)}</label>
      </fieldset>
      <div id="qAcc">${accountSelectHtml('accountId', q.accountId, isCash ? (q.type === 'out' ? 'خرجت من' : 'دخلت في') : isBuy ? 'دفعنا من' : 'قبضنا في')}</div>
      ${field('التليفون (اختياري — لو عايز تبعتله واتساب)', 'phone', q.phone, { attrs: 'inputmode="tel" dir="ltr"' })}
      <div class="field-full" ${isCash ? 'hidden' : ''}>
        <div id="qRows" class="ret-rows"></div>
        <button type="button" class="btn btn-sm" id="qAdd">+ تفاصيل الأصناف (اختياري)</button>
        <datalist id="qFabrics">${sortedFabrics().map(f => `<option value="${esc(fabricLabel(f))}">`).join('')}</datalist>
      </div>
      <div class="form-actions field-full">
        <button class="btn btn-primary" type="submit">حفظ</button>
        ${old ? '' : '<button class="btn btn-wa" type="button" id="qSaveWa">حفظ وابعت واتساب</button>'}
        <button class="btn" type="button" data-close>إلغاء</button>
      </div>
    </form>`, { wide: true });
  const form = $('#qForm');
  const val = l => round2(num(l.meters) * num(l.price));
  const rowHtml = (l, i) => `<div class="ret-row man-row" data-i="${i}">
      <label class="field ret-name"><span>الصنف</span><input data-k="name" list="qFabrics" value="${esc(l.name)}" placeholder="اكتب الصنف" autocomplete="off"></label>
      <label class="field ret-m"><span>الأمتار</span><input type="number" step="any" min="0" data-k="meters" value="${esc(l.meters)}"></label>
      <label class="field ret-p"><span>السعر</span><input type="number" step="any" min="0" data-k="price" value="${esc(l.price)}"></label>
      <div class="ret-val"><span class="muted small">القيمة</span><b>${fmt(val(l))}</b></div>
      <button type="button" class="icon-btn" data-rm="${i}" aria-label="حذف السطر">✕</button>
    </div>`;
  // لو كتبت أصناف، المبلغ بيتحسب منها (وتقدر تغيّره بعدها)
  const syncAmount = () => { const t = round2(lines.reduce((a, l) => a + val(l), 0)); if (t > 0) form.amount.value = t; };
  const draw = () => { $('#qRows').innerHTML = lines.map(rowHtml).join(''); $('#qAdd').textContent = lines.length ? '+ صنف كمان' : '+ تفاصيل الأصناف (اختياري)'; };
  const accVis = () => { $('#qAcc').hidden = form.querySelector('[name=paid]:checked').value !== '1'; };
  draw(); accVis();
  form.querySelectorAll('[name=paid]').forEach(r => { r.onchange = accVis; });
  $('#qRows').addEventListener('input', e => {
    const row = e.target.closest('.ret-row'); if (!row) return;
    const l = lines[+row.dataset.i]; l[e.target.dataset.k] = e.target.value;
    $('.ret-val b', row).textContent = fmt(val(l)); syncAmount();
  });
  $('#qRows').addEventListener('change', e => {
    if (e.target.dataset.k !== 'name') return;
    const row = e.target.closest('.ret-row'); const l = lines[+row.dataset.i];
    const f = db.fabrics.find(x => fabricLabel(x) === String(l.name).trim());
    if (f && !num(l.price)) { l.price = num(isBuy ? (f.cost || f.price) : f.price); $('[data-k=price]', row).value = l.price; $('.ret-val b', row).textContent = fmt(val(l)); syncAmount(); }
  });
  $('#qRows').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { lines.splice(+b.dataset.rm, 1); draw(); syncAmount(); } });
  $('#qAdd').onclick = () => { lines.push({ name: '', meters: '', price: '' }); draw(); const n = $(`.ret-row[data-i="${lines.length - 1}"] [data-k=name]`, form); if (n) n.focus(); };
  // لو الاسم عميل/مورد مسجل، نجيب رقمه
  form.name.onchange = () => {
    if (form.phone.value) return;
    const n = form.name.value.trim();
    const p = [...db.quick].reverse().find(x => x.name === n && x.phone) || db.customers.find(c => c.name === n) || db.suppliers.find(s => s.name === n);
    if (p && p.phone) form.phone.value = p.phone;
  };
  const save = sendWa => {
    const d = formData(form);
    const outLines = [];
    for (const l of lines) {
      const name = String(l.name || '').trim(), meters = round2(l.meters), price = round2(l.price);
      if (!name && !meters && !price) continue;
      if (meters < 0 || price < 0) return toast('الأرقام مينفعش تبقى بالسالب', 'error');
      outLines.push({ name: name || 'صنف', meters, price });
    }
    const paid = isCash || d.paid === '1';
    const rec = { type: q.type, date: d.date, name: d.name.trim(), phone: d.phone.trim(), lines: outLines,
      amount: round2(d.amount), note: d.note.trim(), paid, accountId: paid ? d.accountId : (q.accountId || 'cash'),
      paidDate: paid ? (old && quickPaid(old) && old.paidDate ? old.paidDate : d.date) : '' };
    if (!rec.name) return toast('اكتب الاسم', 'error');
    if (!(rec.amount > 0)) return toast('اكتب المبلغ', 'error');
    let saved;
    if (old) { Object.assign(old, rec); delete old.extra; delete old.extraNote; saved = old; }
    else { saved = Object.assign({ id: uid(), createdBy: currentUser.name, createdAt: new Date().toISOString() }, rec); db.quick.push(saved); }
    saveDB(); closeModal(); toast('تم الحفظ'); render();
    if (sendWa) openWhatsApp(saved.phone, quickText(saved));
  };
  form.onsubmit = e => { e.preventDefault(); save(false); };
  if ($('#qSaveWa')) $('#qSaveWa').onclick = () => { if (form.reportValidity()) save(true); };
}
