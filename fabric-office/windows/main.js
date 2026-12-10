// نظام مكتب القماش — نسخة Windows
// برنامج بسيط بيفتح السيستم المنشور أونلاين في شباك لوحده، وبيتحدث لوحده مع أي تحديث للسيستم.
const { app, BrowserWindow, Menu, shell, nativeImage } = require('electron');
const path = require('path');

const APP_URL = 'https://fathyemad22-ops.github.io/fabric-office/fabric-office/';
const APP_HOST = 'fathyemad22-ops.github.io';
const ICON = path.join(__dirname, 'build', 'icon.png');

let win;

// نسخة واحدة بس من البرنامج: لو اتفتح تاني، نرجع للشباك المفتوح
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

const isAppUrl = url => {
  try { const u = new URL(url); return u.protocol === 'https:' && u.host === APP_HOST; } catch (e) { return false; }
};
const openOutside = url => { if (/^(https?|mailto|tel|whatsapp):/i.test(url)) shell.openExternal(url); };

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    title: 'مكتب القماش',
    icon: nativeImage.createFromPath(ICON),
    backgroundColor: '#f6f4f1',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('page-title-updated', e => { e.preventDefault(); win.setTitle('مكتب القماش'); });

  // روابط واتساب وأي موقع تاني بتفتح في المتصفح أو تطبيق واتساب، والسيستم نفسه يفضل جوه البرنامج
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) return { action: 'allow' };
    openOutside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url === 'app://retry') { e.preventDefault(); win.loadURL(APP_URL); return; }
    if (!isAppUrl(url) && !url.startsWith('file:')) { e.preventDefault(); openOutside(url); }
  });

  // لو مفيش نت: شاشة "حاول تاني"
  win.webContents.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'));
  });

  // كليك يمين: نسخ / لصق في الخانات
  win.webContents.on('context-menu', (e, p) => {
    const items = [];
    if (p.isEditable) items.push({ role: 'cut', label: 'قص' }, { role: 'copy', label: 'نسخ' }, { role: 'paste', label: 'لصق' }, { type: 'separator' }, { role: 'selectAll', label: 'تحديد الكل' });
    else if (p.selectionText) items.push({ role: 'copy', label: 'نسخ' });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });

  win.loadURL(APP_URL);
}

// قايمة مخفية عشان الاختصارات تشتغل: Ctrl+R تحديث، F11 شاشة كاملة، Ctrl +/- تكبير وتصغير
Menu.setApplicationMenu(Menu.buildFromTemplate([
  { label: 'عرض', submenu: [
    { role: 'reload', label: 'تحديث' },
    { role: 'forceReload', label: 'تحديث كامل' },
    { type: 'separator' },
    { role: 'zoomIn', label: 'تكبير' }, { role: 'zoomOut', label: 'تصغير' }, { role: 'resetZoom', label: 'الحجم الأصلي' },
    { type: 'separator' },
    { role: 'togglefullscreen', label: 'شاشة كاملة' },
  ] },
  { label: 'تعديل', submenu: [
    { role: 'undo', label: 'تراجع' }, { role: 'redo', label: 'إعادة' }, { type: 'separator' },
    { role: 'cut', label: 'قص' }, { role: 'copy', label: 'نسخ' }, { role: 'paste', label: 'لصق' }, { role: 'selectAll', label: 'تحديد الكل' },
  ] },
]));

app.setAppUserModelId('com.fabricoffice.desktop');
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
