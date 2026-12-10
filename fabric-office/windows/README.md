# نسخة الويندوز (Fabric Office)

برنامج ويندوز بيفتح السيستم في شباك لوحده (Electron).

## البناء
```
npm install
npx electron-builder --win portable --x64
```
- `win.signAndEditExecutable=false` لأن rcedit محتاج wine؛ الأيقونة والإصدار بيتحطوا بـ `npx resedit` على `dist/win-unpacked/Fabric Office.exe` وبعدين `--prepackaged dist/win-unpacked`.
