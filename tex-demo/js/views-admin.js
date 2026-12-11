/* ========== التقارير والإعدادات والموظفين ========== */
const reportRange = { from: '', to: '' };

function renderReports(view) {
  if (!reportRange.from) { reportRange.from = todayISO().slice(0, 8) + '01'; reportRange.to = todayISO(); }
  const { from, to } = reportRange;
  const inRange = d => d >= from && d <= to;
  const sales = db.sales.filter(s => inRange(s.date));
  const purchases = db.purchases.filter(p => inRange(p.date));
  const expenses = db.expenses.filter(x => inRange(x.date));
  const pays = db.payments.filter(p => inRange(p.date));

  const gross = sales.reduce((a, s) => a + invSubtotal(s), 0);
  const discounts = sales.reduce((a, s) => a + num(s.discount), 0);
  const shipping = sales.reduce((a, s) => a + num(s.shipping), 0);
  const net = sales.reduce((a, s) => a + s.total, 0);
  const cost = sales.reduce((a, s) => a + s.lines.reduce((b, l) => b + lineCost(l), 0), 0);
  const profit = net - cost;
  const expTotal = expenses.reduce((a, x) => a + x.amount, 0);
  const purTotal = purchases.reduce((a, p) => a + p.total, 0);
  const boltsSold = sales.reduce((a, s) => a + s.lines.reduce((b, l) => b + lineBoltCount(l), 0), 0);
  const metersSold = sales.reduce((a, s) => a + s.lines.reduce((b, l) => b + lineMeters(l), 0), 0);
  const moves = moneyMovements().filter(m => inRange(m.date) && m.kind !== 'transfer' && m.kind !== 'closing');
  const cashIn = moves.filter(m => m.amount > 0).reduce((a, m) => a + m.amount, 0);
  const cashOut = moves.filter(m => m.amount < 0).reduce((a, m) => a - m.amount, 0);
  // المرتجعات: بتقلل المبيعات وتكلفتها
  const sRet = db.returns.filter(r => r.kind === 'sale' && inRange(r.date));
  const retValue = sRet.reduce((a, r) => a + r.total, 0);
  const retCost = sRet.reduce((a, r) => a + r.lines.reduce((x, l) => x + lineCost(l), 0), 0);
  // عجز الجرد
  const stLoss = db.stocktakes.filter(t => inRange(t.date)).reduce((a, t) => a + t.items.reduce((x, i) => x + num(i.lossValue), 0), 0);
  const realProfit = (net - retValue) - (cost - retCost) - expTotal - stLoss;
  const transportTotal = purchases.reduce((a, p) => a + num(p.transport), 0);
  const byUser = {};
  sales.forEach(s => { const u = s.createdBy || '—'; byUser[u] = byUser[u] || { count: 0, total: 0, bolts: 0 }; byUser[u].count++; byUser[u].total += s.total; byUser[u].bolts += s.lines.reduce((a, l) => a + lineBoltCount(l), 0); });
  const stagnant = stagnantFabrics().slice(0, 12);

  const byFabric = {};
  sales.forEach(s => s.lines.forEach(l => {
    const key = l.fabricId || 'free:' + l.name;
    const r = byFabric[key] = byFabric[key] || { name: l.name, unit: l.unit, bolts: 0, meters: 0, revenue: 0, profit: 0 };
    r.bolts += lineBoltCount(l); r.meters += lineMeters(l); r.revenue += lineTotal(l); r.profit += lineTotal(l) - lineCost(l);
  }));
  const topFabrics = Object.values(byFabric).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  const maxRev = Math.max(1, ...topFabrics.map(f => f.revenue));

  const byCust = {};
  sales.forEach(s => {
    const n = partyName('customer', s.customerId);
    byCust[n] = byCust[n] || { total: 0, bolts: 0 };
    byCust[n].total += s.total; byCust[n].bolts += s.lines.reduce((a, l) => a + lineBoltCount(l), 0);
  });
  const topCust = Object.entries(byCust).sort((a, b) => b[1].total - a[1].total).slice(0, 10);
  const byCat = {};
  expenses.forEach(x => { byCat[x.category] = (byCat[x.category] || 0) + x.amount; });

  view.innerHTML = `
    <div class="toolbar">
      <label class="inline-field">من <input type="date" id="rFrom" value="${from}"></label>
      <label class="inline-field">إلى <input type="date" id="rTo" value="${to}"></label>
      <button class="btn btn-sm" data-range="today">اليوم</button>
      <button class="btn btn-sm" data-range="month">الشهر ده</button>
      <button class="btn btn-sm" data-range="year">السنة دي</button>
      <span class="spacer"></span>
      <button class="btn" id="rPrint">طباعة التقرير</button>
    </div>
    <div id="reportBody">
      <div class="stats">
        ${statCard('المبيعات', `${money(net)}<small>${boltsSold} توب — ${fmt(metersSold)} متر</small>`)}
        ${retValue ? statCard('مرتجعات العملاء', money(retValue), 'warn') : ''}
        ${statCard('تكلفة التوبات المباعة', `${money(cost - retCost)}<small>شاملة النقل</small>`)}
        ${statCard('المصروفات', money(expTotal), 'warn')}
        ${stLoss ? statCard('عجز الجرد', money(stLoss), 'danger') : ''}
        ${statCard('💰 المكسب الحقيقي', money(realProfit), realProfit >= 0 ? 'accent' : 'danger')}
        ${statCard('المشتريات', `${money(purTotal)}${transportTotal ? `<small>+ نقل ${fmt(transportTotal)}</small>` : ''}`)}
        ${statCard('النقدية الداخلة', money(cashIn))}
        ${statCard('النقدية الخارجة', money(cashOut))}
      </div>
      <p class="muted summary">عدد فواتير البيع: ${sales.length} — إجمالي قبل الخصم: ${money(gross)} — الخصومات: ${money(discounts)}${shipping ? ` — الشحن / المشال على العملاء: ${money(shipping)}` : ''} — المكسب الحقيقي = المبيعات − المرتجعات − تكلفة التوب (شاملة النقل) − المصروفات − عجز الجرد</p>
      <div class="grid-2">
        <section class="card">
          <div class="card-head"><h3>الأصناف الأكثر مبيعاً</h3></div>
          ${topFabrics.length ? `<table class="table compact"><thead><tr><th>الصنف</th><th>التوبات</th><th>المبيعات</th><th>الربح</th></tr></thead><tbody>
            ${topFabrics.map(f => `<tr><td>${esc(f.name)}<div class="bar"><i style="width:${(f.revenue / maxRev * 100).toFixed(1)}%"></i></div></td><td>${f.bolts} <small class="muted">(${fmt(f.meters)} ${esc(f.unit)})</small></td><td>${money(f.revenue)}</td><td>${money(f.profit)}</td></tr>`).join('')}
          </tbody></table>` : emptyState('لا توجد مبيعات في الفترة')}
        </section>
        <section class="card">
          <div class="card-head"><h3>المبيعات حسب العميل</h3></div>
          ${topCust.length ? `<table class="table compact"><thead><tr><th>العميل</th><th>التوبات</th><th>المبيعات</th></tr></thead><tbody>
            ${topCust.map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v.bolts}</td><td>${money(v.total)}</td></tr>`).join('')}
          </tbody></table>` : emptyState('لا توجد مبيعات في الفترة')}
        </section>
        <section class="card">
          <div class="card-head"><h3>الأصناف الواقفة</h3><span class="muted small">مش مرتبطة بالفترة</span></div>
          ${stagnant.length ? `<table class="table compact"><thead><tr><th>الصنف</th><th>في المخزن</th><th>آخر بيع</th><th>قاعد من</th></tr></thead><tbody>
            ${stagnant.map(x => `<tr><td>${esc(fabricLabel(x.f))}</td><td>${x.count} توب</td>
              <td class="${x.sinceSale === null || x.sinceSale > 60 ? 'text-danger' : x.sinceSale > 30 ? 'text-warn' : ''}">${x.sinceSale === null ? 'متباعش خالص' : `من ${x.sinceSale} يوم`}</td>
              <td class="muted">${x.oldestDays !== null ? `${x.oldestDays} يوم` : '—'}</td></tr>`).join('')}
          </tbody></table>` : emptyState('مفيش مخزن')}
        </section>
        ${Object.keys(byUser).length > 1 || Backend.isOnline() ? `<section class="card">
          <div class="card-head"><h3>مبيعات الموظفين</h3></div>
          ${Object.keys(byUser).length ? `<table class="table compact"><thead><tr><th>الموظف</th><th>فواتير</th><th>توب</th><th>المبيعات</th></tr></thead><tbody>
            ${Object.entries(byUser).sort((a, b) => b[1].total - a[1].total).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v.count}</td><td>${v.bolts}</td><td>${money(v.total)}</td></tr>`).join('')}
          </tbody></table>` : emptyState('لا توجد مبيعات في الفترة')}
        </section>` : ''}
        <section class="card">
          <div class="card-head"><h3>المصروفات حسب البند</h3></div>
          ${Object.keys(byCat).length ? `<table class="table compact"><thead><tr><th>البند</th><th>المبلغ</th></tr></thead><tbody>
            ${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${money(v)}</td></tr>`).join('')}
          </tbody></table>` : emptyState('لا توجد مصروفات في الفترة')}
        </section>
      </div>
    </div>`;

  $('#rFrom').onchange = e => { reportRange.from = e.target.value; render(); };
  $('#rTo').onchange = e => { reportRange.to = e.target.value; render(); };
  $$('[data-range]').forEach(b => b.onclick = () => {
    const t = todayISO();
    reportRange.to = t;
    reportRange.from = b.dataset.range === 'today' ? t : b.dataset.range === 'month' ? t.slice(0, 8) + '01' : t.slice(0, 5) + '01-01';
    render();
  });
  $('#rPrint').onclick = () => printHtml(`${printHeader(`<h2>تقرير</h2><p>من ${fmtDate(from)} إلى ${fmtDate(to)}</p>`)}${$('#reportBody').innerHTML}`);
}

/* =====================================================
   الإعدادات
   ===================================================== */
// تحميل نسخة احتياطية، وتسجيل ميعادها عشان التذكير الأسبوعي
function exportBackup() {
  const name = `tex-control-backup-${todayISO()}.json`;
  const json = JSON.stringify(db, null, 2);
  db.settings.lastBackupAt = Date.now();
  saveDB();
  if (window.AndroidBridge && AndroidBridge.saveFile) { AndroidBridge.saveFile(name, json); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('تم تحميل النسخة الاحتياطية');
  if (currentRoute() === 'dashboard') render();
}

const daysSinceBackup = () => (db.settings.lastBackupAt ? Math.floor((Date.now() - db.settings.lastBackupAt) / 86400000) : null);
function renderSettings(view) {
  const s = db.settings;
  const online = Backend.isOnline();
  view.innerHTML = `
    <section class="card">
      <div class="card-head"><h3>بيانات المكتب (بتظهر في الفواتير والواتساب)</h3></div>
      <form id="setForm" class="form-grid">
        ${field('اسم المكتب', 'shopName', s.shopName, { required: true })}
        ${field('التليفون', 'phone', s.phone, { attrs: 'dir="ltr"' })}
        ${field('العنوان', 'address', s.address)}
        ${field('العملة', 'currency', s.currency)}
        ${field('رسالة أسفل الفاتورة', 'invoiceNote', s.invoiceNote)}
        ${field('رابط صفحة التصويت (لو عملتلها رابط لوحده)', 'voteUrl', s.voteUrl || '', { attrs: 'dir="ltr" placeholder="https://..."', hint: 'سيبه فاضي عشان يستخدم الرابط اللي جوه السيستم' })}
        <div class="form-actions field-full"><button class="btn btn-primary" type="submit">حفظ البيانات</button></div>
      </form>
    </section>

    <section class="card">
      <div class="card-head"><h3>سياسة الآجل</h3></div>
      <form id="creditForm" class="form-grid">
        ${field('أقصى مبلغ آجل لأي عميل', 'creditLimit', s.creditLimit, { type: 'number', attrs: 'step="any" min="0"', hint: 'العميل مياخدش فاتورة آجل لو هيعدّي المبلغ ده. اكتب 0 لو مفيش حد' })}
        ${field('أقل مقدم في الفاتورة الآجل (%)', 'minDownPct', s.minDownPct, { type: 'number', attrs: 'step="1" min="0" max="100"', hint: 'مثلاً 50 = يدفع نص الفاتورة على الأقل' })}
        ${field('القسط الأسبوعي', 'weeklyInstallment', s.weeklyInstallment, { type: 'number', attrs: 'step="any" min="0"', hint: 'المبلغ اللي العميل المفروض يدفعه كل أسبوع' })}
        <p class="field-full muted small">تقدر تغير الحد والقسط لعميل معين من بيانات العميل نفسه.</p>
        <div class="form-actions field-full"><button class="btn btn-primary" type="submit">حفظ</button></div>
      </form>
    </section>

    <section class="card">
      <div class="card-head"><h3>أماكن الفلوس (الخزنة)</h3></div>
      <form id="accForm">
        <table class="table compact"><thead><tr><th>الاسم</th><th>الرصيد وقت بداية السيستم</th><th>الرصيد دلوقتي</th></tr></thead>
          <tbody>${accountsList().map(a => `<tr data-acc="${esc(a.id)}"><td><input name="name_${esc(a.id)}" value="${esc(a.name)}" aria-label="اسم الحساب"></td>
            <td><input type="number" step="any" name="open_${esc(a.id)}" value="${num((s.accountOpening || {})[a.id]) || ''}" placeholder="0" aria-label="الرصيد الافتتاحي"></td>
            <td>${money(accountBalance(a.id))}</td></tr>`).join('')}</tbody></table>
        <div class="row-actions"><button class="btn btn-primary" type="submit">حفظ</button><button class="btn" type="button" id="addAcc">+ حساب تاني (بنك، إنستاباي...)</button></div>
      </form>
    </section>

    ${online ? `
    <section class="card">
      <div class="card-head"><h3>الموظفين والصلاحيات</h3><button class="btn btn-primary btn-sm" id="addUser">+ موظف جديد</button></div>
      <div id="usersList"></div>
    </section>` : ''}

    <section class="card">
      <div class="card-head"><h3>التشغيل أونلاين</h3><span class="badge ${online ? 'ok' : 'warn'}">${online ? 'متصل أونلاين' : 'على الجهاز ده بس'}</span></div>
      ${online ? `<p class="muted">النظام شغال أونلاين: البيانات متزامنة بين كل الأجهزة، وكل موظف بيدخل بحسابه. ولو النت قطع، تقدر تكمل شغل عادي والبيانات هتتبعت لما النت يرجع.</p>
        ${window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey ? '' : '<button class="btn btn-ghost-danger" id="fbDisconnect">فصل الربط على الجهاز ده</button>'}`
      : `<p class="muted">عشان تفتح النظام من أكتر من جهاز (موبايل، لابتوب، كمبيوتر المحل) وتعمل حسابات للموظفين، اربطه بـ Firebase (مجاني). الخطوات بالتفصيل في ملف <b>SETUP_ONLINE.md</b>.</p>
        <label class="field"><span>الصق بيانات Firebase (firebaseConfig) هنا</span><textarea id="fbConfig" rows="5" dir="ltr" placeholder='{ apiKey: "...", authDomain: "...", projectId: "...", ... }'></textarea></label>
        <div class="row-actions"><button class="btn btn-primary" id="fbConnect">ربط وتشغيل أونلاين</button></div>
        <p class="muted small">ملاحظة: البيانات الموجودة دلوقتي على الجهاز ده مش هتتنقل لوحدها. اعمل نسخة احتياطية الأول، وبعد الربط والدخول استرجعها من نفس الشاشة دي.</p>`}
    </section>

    <section class="card">
      <div class="card-head"><h3>النسخ الاحتياطي</h3></div>
      <p class="muted">اعمل نسخة احتياطية بشكل دوري واحتفظ بالملف في مكان آمن (فلاشة أو جوجل درايف).</p>
      <div class="row-actions">
        <button class="btn btn-primary" id="exportBtn">تحميل نسخة احتياطية</button>
        <label class="btn">استرجاع نسخة احتياطية<input type="file" id="importFile" accept="application/json,.json" hidden></label>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h3>منطقة الخطر</h3></div>
      <div class="row-actions">
        <button class="btn btn-danger" id="wipeBtn">مسح كل البيانات</button>
      </div>
    </section>`;

  $('#creditForm').onsubmit = e => {
    e.preventDefault();
    const d = formData(e.target);
    Object.assign(db.settings, { creditLimit: round2(d.creditLimit), minDownPct: Math.min(100, Math.max(0, num(d.minDownPct))), weeklyInstallment: round2(d.weeklyInstallment) });
    saveDB(); toast('تم حفظ سياسة الآجل'); render();
  };
  $('#accForm').onsubmit = e => {
    e.preventDefault();
    const d = formData(e.target);
    db.settings.accounts = accountsList().map(a => ({ id: a.id, name: (d['name_' + a.id] || a.name).trim() || a.name }));
    db.settings.accountOpening = Object.fromEntries(accountsList().map(a => [a.id, round2(d['open_' + a.id])]));
    saveDB(); toast('تم الحفظ'); render();
  };
  $('#addAcc').onclick = () => {
    const name = prompt('اسم الحساب الجديد (مثلاً: إنستاباي أو بنك مصر):');
    if (!name || !name.trim()) return;
    db.settings.accounts = [...accountsList(), { id: 'acc' + uid(), name: name.trim() }];
    saveDB(); toast('تم إضافة الحساب'); render();
  };
  $('#setForm').onsubmit = e => {
    e.preventDefault();
    const d = formData(e.target);
    Object.assign(db.settings, { shopName: d.shopName.trim() || (window.CLIENT && CLIENT.shopName) || 'اسم المحل', phone: d.phone.trim(), address: d.address.trim(), currency: d.currency.trim() || 'ج.م', invoiceNote: d.invoiceNote.trim(), voteUrl: (d.voteUrl || '').trim() });
    saveDB(); Backend.publishPublicInfo(); toast('تم حفظ البيانات'); render();
  };

  if (online) {
    drawUsers();
    $('#addUser').onclick = () => openUserForm();
    if ($('#fbDisconnect')) $('#fbDisconnect').onclick = async () => {
      if (!(await confirmDialog('فصل الربط الأونلاين على الجهاز ده؟ البيانات الأونلاين مش هتتمسح.', 'فصل'))) return;
      localStorage.removeItem('texControl.firebaseConfig');
      await Backend.signOut(); location.reload();
    };
  } else {
    $('#fbConnect').onclick = () => {
      const cfg = parseFirebaseConfig($('#fbConfig').value);
      if (!cfg) return toast('البيانات دي مش مظبوطة. انسخ الجزء اللي فيه apiKey و projectId كامل.', 'error');
      localStorage.setItem('texControl.firebaseConfig', JSON.stringify(cfg));
      toast('تم الربط — هيتم فتح شاشة الدخول');
      setTimeout(() => location.reload(), 800);
    };
  }

  $('#exportBtn').onclick = exportBackup;
  $('#importFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (!Array.isArray(raw.fabrics) || !Array.isArray(raw.sales)) throw new Error('bad');
      if (!(await confirmDialog('استرجاع النسخة هيستبدل كل البيانات الحالية. متأكد؟', 'استرجاع'))) return;
      const data = normalizeData(raw);
      Object.keys(data).forEach(k => { db[k] = data[k]; });
      saveDB(); toast('تم استرجاع النسخة الاحتياطية'); render();
    } catch (err) {
      toast('الملف ده مش نسخة احتياطية صحيحة', 'error');
    } finally { e.target.value = ''; }
  };
  $('#wipeBtn').onclick = () => {
    openModal('مسح كل البيانات', `
      <form id="wipeForm">
        <p class="credit-msg">⚠️ هيتم مسح كل الأصناف والتوبات والعملاء والفواتير والحسابات نهائياً، ومش هتقدر ترجعها غير من نسخة احتياطية.</p>
        <div class="row-actions"><button type="button" class="btn" id="wipeBackup">💾 تحميل نسخة احتياطية الأول</button></div>
        <label class="field" style="margin-top:12px"><span>عشان تأكد، اكتب كلمة <b>مسح</b></span><input name="confirm" autocomplete="off"></label>
        <div class="form-actions"><button class="btn btn-danger" type="submit">مسح كل البيانات</button><button class="btn" type="button" data-close>إلغاء</button></div>
      </form>`);
    $('#wipeBackup').onclick = exportBackup;
    $('#wipeForm').onsubmit = e => {
      e.preventDefault();
      if (e.target.confirm.value.trim() !== 'مسح') return toast('اكتب كلمة "مسح" بالظبط عشان تأكد', 'error');
      const fresh = defaultData(); fresh.settings = db.settings;
      Object.keys(fresh).forEach(k => { db[k] = fresh[k]; });
      saveDB(); closeModal(); toast('تم مسح البيانات'); location.hash = '#dashboard'; render();
    };
  };
}

/* يقبل الكود اللي Firebase بيديه (const firebaseConfig = {...}) أو JSON */
function parseFirebaseConfig(text) {
  const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
  const cfg = {};
  keys.forEach(k => {
    const m = text.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) cfg[k] = m[1];
  });
  return cfg.apiKey && cfg.projectId && cfg.appId ? cfg : null;
}

/* ---------- الموظفين ---------- */
function drawUsers() {
  const box = $('#usersList');
  if (!box) return;
  const users = [...Backend.users].sort((a, b) => (a.role === 'owner' ? -1 : 1) - (b.role === 'owner' ? -1 : 1));
  box.innerHTML = users.length ? `<div class="table-wrap"><table class="table compact">
    <thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الصلاحيات</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${users.map(u => `<tr>
      <td><b>${esc(u.name)}</b></td>
      <td dir="ltr" class="text-end">${esc(u.login || u.email)}</td>
      <td class="small">${u.role === 'owner' ? '<span class="badge ok">صاحب المكتب — كل الصلاحيات</span>' : PERMS.filter(([k]) => u.perms && u.perms[k]).map(([, l]) => esc(l)).join('، ') || '<span class="muted">عرض فقط</span>'}</td>
      <td>${u.active ? '<span class="badge ok">شغال</span>' : '<span class="badge danger">موقوف</span>'}</td>
      <td class="actions">${u.role === 'owner' ? '' : `<button class="btn btn-sm" data-edit="${u.uid}">تعديل</button>
        <button class="btn btn-sm ${u.active ? 'btn-ghost-danger' : ''}" data-toggle="${u.uid}">${u.active ? 'إيقاف' : 'تشغيل'}</button>`}</td>
    </tr>`).join('')}</tbody></table></div>` : emptyState('جاري التحميل...');
  box.onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    const u = Backend.users.find(x => x.uid === (t.dataset.edit || t.dataset.toggle));
    if (t.dataset.edit) openUserForm(u);
    if (t.dataset.toggle) {
      try { await Backend.updateUser(u.uid, { active: !u.active }); toast(u.active ? 'تم إيقاف الحساب' : 'تم تشغيل الحساب'); }
      catch (err) { toast('حصلت مشكلة', 'error'); }
    }
  };
}

function openUserForm(u) {
  const perms = u ? (u.perms || {}) : { sales: true };
  openModal(u ? `تعديل: ${u.name}` : 'موظف جديد', `
    <form id="userForm" class="form-grid">
      ${field('اسم الموظف', 'name', u ? u.name : '', { required: true })}
      ${u ? `<p class="muted">اسم الدخول: <b dir="ltr">${esc(u.login || u.email)}</b></p>` : `
        ${field('اسم الدخول', 'login', '', { required: true, attrs: 'dir="ltr" autocomplete="off"', hint: 'بالإنجليزي، مثلاً ahmed — أو إيميل' })}
        ${field('كلمة السر', 'password', '', { type: 'text', required: true, attrs: 'minlength="6" autocomplete="off"', hint: '6 حروف أو أكتر — بلغها للموظف' })}`}
      <fieldset class="field-full perms">
        <legend>الصلاحيات</legend>
        ${PERMS.map(([k, l]) => `<label class="check"><input type="checkbox" name="perm_${k}" ${perms[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
        <small class="muted">أي موظف يقدر يشوف المخزن والعملاء وفواتير البيع. الصلاحيات دي بتحدد هو يقدر يعمل إيه زيادة.</small>
      </fieldset>
      <div class="form-actions field-full">
        <button class="btn btn-primary" type="submit">${u ? 'حفظ' : 'إنشاء الحساب'}</button>
        ${u && !(u.email || '').endsWith(LOGIN_DOMAIN) ? '<button class="btn" type="button" id="resetPw">إرسال رابط تغيير كلمة السر</button>' : ''}
        <button class="btn" type="button" data-close>إلغاء</button>
      </div>
    </form>`);
  const form = $('#userForm');
  if ($('#resetPw')) $('#resetPw').onclick = async () => {
    try { await Backend.sendReset(u.email); toast('تم إرسال الرابط على إيميل الموظف'); } catch (e) { toast('مقدرتش أبعت الرابط', 'error'); }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const d = formData(form);
    const p = {};
    PERMS.forEach(([k]) => { p[k] = !!d['perm_' + k]; });
    e.submitter.disabled = true;
    try {
      if (u) await Backend.updateUser(u.uid, { name: d.name.trim(), perms: p });
      else await Backend.createEmployee({ name: d.name.trim(), login: d.login, password: d.password, perms: p });
      closeModal(); toast(u ? 'تم الحفظ' : 'تم إنشاء حساب الموظف');
    } catch (err) {
      e.submitter.disabled = false;
      toast({ 'auth/email-already-in-use': 'اسم الدخول ده مستخدم قبل كده', 'auth/weak-password': 'كلمة السر لازم 6 حروف على الأقل', 'auth/invalid-email': 'اسم الدخول لازم يكون حروف إنجليزي وأرقام بس' }[err.code] || 'حصلت مشكلة، جرب تاني', 'error');
    }
  };
}
