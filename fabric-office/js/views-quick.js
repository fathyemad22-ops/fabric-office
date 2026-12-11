/* =====================================================
   حساب سريع: ناس بناخد منهم أو بنديهم حاجة ونخلّص معاهم في ساعتها
   من غير ما نفتحلهم حساب عميل أو مورد. الفلوس بتدخل/تخرج من الخزنة علطول.
   type: 'buy' (اشترينا ودفعنا) | 'sell' (بعنا وقبضنا)
   ===================================================== */
const quickState = { filter: 'all', month: '' };
const quickTotal = q => round2((q.lines || []).reduce((a, l) => a + num(l.meters) * num(l.price), 0) + num(q.extra));
const quickCan = () => can('sales') || can('purchases') || can('payments');

function renderQuick(view) {
  if (!quickState.month) quickState.month = todayISO().slice(0, 7);
  const m = quickState.month;
  const inMonth = db.quick.filter(q => q.date.startsWith(m));
  const buyT = inMonth.filter(q => q.type === 'buy').reduce((a, q) => a + quickTotal(q), 0);
  const sellT = inMonth.filter(q => q.type === 'sell').reduce((a, q) => a + quickTotal(q), 0);
  const list = inMonth.filter(q => quickState.filter === 'all' || q.type === quickState.filter)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const editable = can('edit');
  view.innerHTML = `
    <div class="toolbar">
      <button class="btn btn-primary" id="qBuy">+ اشترينا ودفعنا</button>
      <button class="btn btn-primary" id="qSell">+ بعنا وقبضنا</button>
      <span class="spacer"></span>
      <label class="small">الشهر <input type="month" id="qMonth" value="${esc(m)}"></label>
    </div>
    <div class="chips" id="qTabs">
      <button class="chip ${quickState.filter === 'all' ? 'active' : ''}" data-f="all">الكل (${inMonth.length})</button>
      <button class="chip ${quickState.filter === 'buy' ? 'active' : ''}" data-f="buy">اشترينا: ${money(buyT)}</button>
      <button class="chip ${quickState.filter === 'sell' ? 'active' : ''}" data-f="sell">بعنا: ${money(sellT)}</button>
    </div>
    <div id="qList">${list.length ? `
      <div class="table-wrap card"><table class="table">
        <thead><tr><th>التاريخ</th><th>النوع</th><th>الاسم</th><th>الأصناف</th><th>المبلغ</th><th>الفلوس</th><th></th></tr></thead>
        <tbody>${list.map(q => `<tr>
          <td>${fmtDate(q.date)}${q.createdBy && Backend.isOnline() ? `<div class="muted small">${esc(q.createdBy)}</div>` : ''}</td>
          <td>${q.type === 'buy' ? '<span class="badge warn">اشترينا</span>' : '<span class="badge ok">بعنا</span>'}</td>
          <td><b>${esc(q.name)}</b>${q.phone ? `<div class="muted small" dir="ltr">${esc(q.phone)}</div>` : ''}</td>
          <td class="small">${(q.lines || []).map(l => `${esc(l.name)}${num(l.meters) ? ` — ${fmt(l.meters)} م × ${fmt(l.price)}` : ''}`).join('<br>')}${num(q.extra) ? `<br><span class="muted">${esc(q.extraNote || 'مبلغ إضافي')}: ${fmt(q.extra)}</span>` : ''}${q.note ? `<div class="muted">${esc(q.note)}</div>` : ''}</td>
          <td><b>${money(quickTotal(q))}</b></td>
          <td class="small">${q.type === 'buy' ? 'من' : 'في'} ${esc(accountName(q.accountId || 'cash'))}</td>
          <td class="actions">${q.phone ? `<button class="btn btn-sm btn-wa" data-wa="${q.id}">واتساب</button>` : ''}${editable ? `<button class="btn btn-sm" data-edit="${q.id}">تعديل</button><button class="btn btn-sm btn-ghost-danger" data-del="${q.id}">حذف</button>` : ''}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : emptyState('مفيش حساب سريع في الشهر ده. استخدمه للناس اللي بتاخد منهم أو تديهم حاجة وتخلّص معاهم في ساعتها.')}</div>
    <p class="muted summary">💡 الحساب السريع مش بيفتح حساب للشخص ومش بيأثر على المخزن — الفلوس بس بتدخل أو تخرج من الخزنة علطول.</p>`;
  $('#qBuy').onclick = () => openQuickForm('buy');
  $('#qSell').onclick = () => openQuickForm('sell');
  $('#qMonth').onchange = e => { quickState.month = e.target.value || todayISO().slice(0, 7); render(); };
  $('#qTabs').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { quickState.filter = b.dataset.f; render(); } };
  $('#qList').onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    const q = byId(db.quick, t.dataset.edit || t.dataset.del || t.dataset.wa); if (!q) return;
    if (t.dataset.wa) openWhatsApp(q.phone, quickText(q));
    if (t.dataset.edit) openQuickForm(q.type, q.id);
    if (t.dataset.del && await confirmDialog(`حذف الحساب السريع "${q.name}" بمبلغ ${fmt(quickTotal(q))}؟`)) {
      db.quick = db.quick.filter(x => x.id !== q.id); saveDB(); toast('تم الحذف'); render();
    }
  };
}

function quickText(q) {
  const cur = db.settings.currency;
  return [`*${db.settings.shopName}*`, q.type === 'buy' ? `استلمنا من: ${q.name}` : `بيان: ${q.name}`, fmtDate(q.date), '',
    ...(q.lines || []).map(l => `${l.name}${num(l.meters) ? `: ${fmt(l.meters)} م × ${fmt(l.price)} = ${fmt(num(l.meters) * num(l.price))}` : ''}`),
    num(q.extra) ? `${q.extraNote || 'مبلغ إضافي'}: ${fmt(q.extra)}` : '', '',
    `*الإجمالي: ${fmt(quickTotal(q))} ${cur}*`, q.type === 'buy' ? 'تم الدفع بالكامل ✅' : 'تم الاستلام بالكامل ✅'].filter((x, k, a) => x !== '' || a[k - 1] !== '').join('\n');
}

function openQuickForm(type, id) {
  if (!quickCan()) return toast('مش مسموحلك', 'error');
  const old = id ? byId(db.quick, id) : null;
  const q = old || { type, date: todayISO(), name: '', phone: '', lines: [], extra: '', extraNote: '', accountId: 'cash', note: '' };
  const isBuy = q.type === 'buy';
  let lines = (q.lines || []).map(l => ({ ...l }));
  if (!lines.length) lines.push({ name: '', meters: '', price: '' });
  const names = [...new Set([...db.quick.map(x => x.name), ...db.customers.map(c => c.name), ...db.suppliers.map(s => s.name)].filter(Boolean))];
  openModal(old ? 'تعديل حساب سريع' : (isBuy ? 'حساب سريع — اشترينا ودفعنا' : 'حساب سريع — بعنا وقبضنا'), `
    <form id="qForm" class="form-grid">
      <label class="field"><span>${isBuy ? 'اشترينا من' : 'بعنا لـ'} <b class="req">*</b></span><input name="name" list="qNames" value="${esc(q.name)}" required autocomplete="off" placeholder="اكتب الاسم"></label>
      <datalist id="qNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      ${field('التليفون (لو عايز تبعتله واتساب)', 'phone', q.phone, { attrs: 'inputmode="tel" dir="ltr"' })}
      ${field('التاريخ', 'date', q.date, { type: 'date', required: true })}
      <div class="field-full">
        <div id="qRows" class="ret-rows"></div>
        <button type="button" class="btn btn-sm" id="qAdd">+ صنف كمان</button>
        <datalist id="qFabrics">${sortedFabrics().map(f => `<option value="${esc(fabricLabel(f))}">`).join('')}</datalist>
      </div>
      ${field('مبلغ إضافي (نقل / مشال...)', 'extra', q.extra, { type: 'number', attrs: 'step="any" min="0" placeholder="0"' })}
      ${field('المبلغ الإضافي ده إيه؟', 'extraNote', q.extraNote)}
      ${accountSelectHtml('accountId', q.accountId, isBuy ? 'دفعنا من' : 'قبضنا في')}
      ${field('ملاحظات', 'note', q.note)}
      <div class="field-full q-total"><span>الإجمالي</span> <b id="qTotal">0</b></div>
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
      ${lines.length > 1 ? `<button type="button" class="icon-btn" data-rm="${i}" aria-label="حذف السطر">✕</button>` : ''}
    </div>`;
  const total = () => { $('#qTotal').textContent = money(round2(lines.reduce((a, l) => a + val(l), 0) + num(form.extra.value))); };
  const draw = () => { $('#qRows').innerHTML = lines.map(rowHtml).join(''); total(); };
  draw();
  $('#qRows').addEventListener('input', e => {
    const row = e.target.closest('.ret-row'); if (!row) return;
    const l = lines[+row.dataset.i]; l[e.target.dataset.k] = e.target.value;
    $('.ret-val b', row).textContent = fmt(val(l)); total();
  });
  $('#qRows').addEventListener('change', e => {
    if (e.target.dataset.k !== 'name') return;
    const row = e.target.closest('.ret-row'); const l = lines[+row.dataset.i];
    const f = db.fabrics.find(x => fabricLabel(x) === String(l.name).trim());
    if (f && !num(l.price)) { l.price = num(isBuy ? (f.cost || f.price) : f.price); $('[data-k=price]', row).value = l.price; $('.ret-val b', row).textContent = fmt(val(l)); total(); }
  });
  $('#qRows').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { lines.splice(+b.dataset.rm, 1); draw(); } });
  $('#qAdd').onclick = () => { lines.push({ name: '', meters: '', price: '' }); draw(); const n = $(`.ret-row[data-i="${lines.length - 1}"] [data-k=name]`, form); if (n) n.focus(); };
  form.extra.oninput = total;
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
      if (!name) return toast('اكتب اسم الصنف', 'error');
      if (meters < 0 || price < 0) return toast('الأرقام مينفعش تبقى بالسالب', 'error');
      if (!(meters > 0) || !(price > 0)) return toast(`اكتب الأمتار والسعر لـ "${name}"`, 'error');
      outLines.push({ name, meters, price });
    }
    const rec = { type: q.type, date: d.date, name: d.name.trim(), phone: d.phone.trim(), lines: outLines,
      extra: round2(d.extra), extraNote: d.extraNote.trim(), accountId: d.accountId, note: d.note.trim() };
    if (!rec.name) return toast('اكتب الاسم', 'error');
    if (!(quickTotal(rec) > 0)) return toast('اكتب الصنف والأمتار والسعر', 'error');
    let saved;
    if (old) { Object.assign(old, rec); saved = old; }
    else { saved = Object.assign({ id: uid(), createdBy: currentUser.name, createdAt: new Date().toISOString() }, rec); db.quick.push(saved); }
    saveDB(); closeModal(); toast('تم الحفظ'); render();
    if (sendWa) openWhatsApp(saved.phone, quickText(saved));
  };
  form.onsubmit = e => { e.preventDefault(); save(false); };
  if ($('#qSaveWa')) $('#qSaveWa').onclick = () => { if (form.reportValidity()) save(true); };
}
