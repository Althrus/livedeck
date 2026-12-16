// Dijalankan electron-builder setelah aplikasi dikemas: menanam ikon LiveDeck dan info versi ke LiveDeck.exe dengan `resedit` (JS murni),
// sehingga build Windows bisa dibuat dari Linux/macOS/CI tanpa Wine. Di Windows asli langkah ini juga aman.
const fs = require("fs"), path = require("path");
exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== "win32") return;
  const R = require("resedit"), info = ctx.packager.appInfo;
  const exePath = path.join(ctx.appOutDir, info.productFilename + ".exe");
  const exe = R.NtExecutable.from(fs.readFileSync(exePath)), res = R.NtExecutableResource.from(exe);

  const ico = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, "icon.ico")));
  const groups = R.Resource.IconGroupEntry.fromEntries(res.entries);
  if (!groups.length) throw new Error("LiveDeck.exe tidak punya grup ikon; tidak bisa mengganti ikon");
  groups.forEach(g => R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map(i => i.data)));

  const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (vi) {
    const [maj, min, pat] = info.version.split(/[.-]/).map(n => parseInt(n, 10) || 0);
    vi.setFileVersion(maj, min, pat, 0); vi.setProductVersion(maj, min, pat, 0);
    const lang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
    vi.setStringValues(lang, { FileDescription: "LiveDeck", ProductName: "LiveDeck", InternalName: "LiveDeck", OriginalFilename: "LiveDeck.exe", CompanyName: "LiveDeck", LegalCopyright: "MIT License", FileVersion: info.version, ProductVersion: info.version });
    vi.outputToResourceEntries(res.entries);
  }
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log("  • ikon dan info versi ditanam ke " + path.basename(exePath));
};
