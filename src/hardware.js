// Deteksi nama hardware (otomatis, tanpa konfigurasi) dan pembacaan beban PC secara live.
const si = require("systeminformation");

const stripBrand = s => String(s || "").replace(/\((R|TM|r|tm)\)|[™®]/g, "").replace(/\s+/g, " ").trim();
function cleanCpu(brand) {
  return stripBrand(brand)
    .replace(/^(?:\d+(?:st|nd|rd|th)\s+)?Gen\s+/i, "")           // "12th Gen Intel ..." / "Gen Intel ..."
    .replace(/\s+CPU\b.*$/i, "").replace(/\s+@.*$/, "")
    .replace(/\s+\d+-Core Processor\b/i, "").replace(/\s+Processor\b/i, "")
    .replace(/^(Intel|AMD)\s+/i, "").replace(/^Core\s+(?=i\d)/i, "")
    .replace(/\s+/g, " ").trim();
}
function cleanGpu(model) {
  return stripBrand(model)
    .replace(/^NVIDIA\s+(GeForce\s+)?/i, "").replace(/^AMD\s+/i, "").replace(/^Intel\s+/i, "")
    .replace(/\s+/g, " ").trim();
}
const isDiscrete = c => /nvidia|amd|advanced micro|radeon|arc/i.test((c.vendor || "") + " " + (c.model || "")) && !/graphics\s*\d|uhd|iris/i.test(c.model || "");
function pickGpu(controllers = []) {
  const list = controllers.filter(c => c && c.model);
  list.sort((a, b) => (isDiscrete(b) - isDiscrete(a)) || ((b.vram || 0) - (a.vram || 0)));
  return list[0] || null;
}

// Nama hardware statis (sekali saat start). Hasilnya dipakai kartu spek overlay dan balasan !spek.
async function detectHardware() {
  const hw = { cpu: "", gpu: "", ram: "", ramType: "" };
  try { const c = await si.cpu(); hw.cpu = cleanCpu(c.brand || ((c.manufacturer || "") + " " + (c.model || ""))); } catch (e) {}
  try { const g = pickGpu((await si.graphics()).controllers); if (g) hw.gpu = cleanGpu(g.model); } catch (e) {}
  try {
    const m = await si.mem(); hw.ram = Math.round(m.total / 1073741824) + " GB";
    const lay = await si.memLayout(); const t = (lay.find(x => /^DDR\d/i.test(x.type || "")) || {}).type; if (t) hw.ramType = t.toUpperCase();
  } catch (e) {}
  return hw;
}
const hwText = hw => [hw.cpu, hw.gpu, hw.ram && (hw.ram + (hw.ramType ? " " + hw.ramType : ""))].filter(Boolean).join(" · ");

// Beban live (CPU/GPU/RAM) — dipanggil tiap beberapa detik.
async function readLoad() {
  const [l, m, g, t] = await Promise.all([si.currentLoad(), si.mem(), si.graphics(), si.cpuTemperature()]);
  const gpu = pickGpu(g.controllers) || {};
  return {
    cpu: Math.round(l.currentLoad), cpuTemp: t.main > 0 ? Math.round(t.main) : null,
    ram: +((m.total - m.available) / 1073741824).toFixed(1), ramTotal: Math.round(m.total / 1073741824),
    gpu: gpu.utilizationGpu != null ? Math.round(gpu.utilizationGpu) : null,
    gpuTemp: gpu.temperatureGpu != null ? Math.round(gpu.temperatureGpu) : null
  };
}
module.exports = { cleanCpu, cleanGpu, pickGpu, detectHardware, hwText, readLoad };
