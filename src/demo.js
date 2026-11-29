// Mode demo: membuat event TikTok palsu agar overlay bisa dicoba tanpa live (juga untuk screenshot dan tes).
const NAMES = ["Sari Dewi", "Budi", "Dedi Pratama", "Rina", "Joko", "Anto Wijaya", "Fani", "Mira", "Bimo", "Putri", "Raka", "Nadia", "Yoga", "Lestari"];
const COLORS = [["#4a90e2", "#7b4ae2"], ["#50c878", "#1b7a46"], ["#e2a14a", "#a0522d"], ["#e24a8d", "#8d1b4a"], ["#f5a623", "#d21f3c"], ["#5ac8fa", "#0a84ff"]];
const G = { rose: { name: "Rose", d: 1, type: 1 }, tiktok: { name: "TikTok", d: 1, type: 1 }, heart: { name: "Finger Heart", d: 5, type: 1 }, donut: { name: "Doughnut", d: 30, type: 1 }, galaxy: { name: "Galaxy", d: 1000, type: 2 }, lion: { name: "Lion", d: 29999, type: 2 } };
// gift kecil jauh lebih sering daripada gift besar, seperti live sungguhan
const GIFTS = [...Array(10).fill(G.rose), ...Array(8).fill(G.tiktok), ...Array(6).fill(G.heart), ...Array(4).fill(G.donut), ...Array(2).fill(G.galaxy), G.lion];

const svg = (a, b) => "data:image/svg+xml;utf8," + encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='100' height='100' fill='url(#g)'/><circle cx='50' cy='40' r='18' fill='#fff' opacity='.85'/><ellipse cx='50' cy='88' rx='30' ry='24' fill='#fff' opacity='.85'/></svg>`);
const pick = a => a[Math.floor(Math.random() * a.length)];

// emit(eventName, data); E = daftar nama event dari tiktok-live-connector (WebcastEvent)
function startDemo(emit, E, opts = {}) {
  const every = opts.everyMs ?? 1500, timers = [];
  const people = NAMES.map((n, i) => ({ id: "demo" + i, nickname: n, avatarThumb: { urlList: [svg(...COLORS[i % COLORS.length])] } }));
  let viewers = 25, total = 40;
  const tick = () => {
    viewers = Math.max(3, viewers + Math.round((Math.random() - 0.45) * 6)); total += Math.random() < 0.5 ? 1 : 0;
    emit(E.ROOM_USER, { total: String(viewers), totalUser: String(total) });
    const r = Math.random(), u = pick(people);
    if (r < 0.35) emit(E.LIKE, { count: 1 + Math.floor(Math.random() * 25), total: String(Math.floor(Date.now() / 1000) % 100000), user: u });
    else if (r < 0.5) emit(E.MEMBER, { user: u });
    else if (r < 0.62) emit(E.FOLLOW, { user: u });
    else if (r < 0.78) { const g = pick(GIFTS); emit(E.GIFT, { user: u, repeatCount: 1 + Math.floor(Math.random() * 4), repeatEnd: 1, gift: { name: g.name, diamondCount: g.d, type: g.type, image: { urlList: [] } } }); }
    else if (r < 0.9) emit(E.CHAT, { user: u, content: pick(["!join", "!spek", "!top", "!target", "!liker", "gg!", "keren", "1", "2", "!merah", "!merah", "!biru", "!biru"]) });
  };
  timers.push(setInterval(tick, every));
  return () => timers.forEach(clearInterval);
}
module.exports = { startDemo, svg };
