// Spesifikasi PC yang diisi MANUAL di aplikasi (Kontrol live > Spesifikasi PC). Tidak ada deteksi otomatis: pembaca hardware otomatis
// dihapus karena library-nya memanggil nvidia-smi.exe secara sinkron tanpa batas waktu dan membekukan seluruh program saat game membebani GPU.
// Teks "CPU · GPU · RAM [tipe]" untuk balasan !spek dan kartu di overlay.
const hwText = hw => [hw.cpu, hw.gpu, hw.ram && (hw.ram + (hw.ramType ? " " + hw.ramType : ""))].filter(Boolean).join(" · ");
module.exports = { hwText };
