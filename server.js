const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });
const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || "/data";
const DB_FILE = path.join(DATA_DIR, "farm-world.json");

app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(__dirname, "public")));

let db = { players: {}, leaderboard: [], duelsPlayed: 0 };
function load() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch (e) { console.error("DB load failed:", e.message); }
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DB_FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(db));
      fs.renameSync(tmp, DB_FILE);
    } catch (e) { console.error("DB save failed:", e.message); }
  }, 250);
}
load();

const cleanName = s => String(s || "Farmer").replace(/[<>]/g, "").trim().slice(0, 18) || "Farmer";
app.get("/api/health", (_, res) => res.json({ ok: true, service: "Atlas Farm Studio" }));
app.get("/api/leaderboard", (_, res) => {
  const rows = Object.values(db.players).map(p => ({
    name: p.name, level: p.level || 1, xp: p.xp || 0, coins: p.coins || 0,
    harvests: p.harvests || 0
  })).sort((a,b) => b.xp - a.xp).slice(0, 30);
  res.json(rows);
});
app.get("/api/player/:name", (req, res) => {
  const name = cleanName(req.params.name);
  res.json(db.players[name.toLowerCase()] || null);
});
app.post("/api/player", (req, res) => {
  const name = cleanName(req.body.name);
  const state = req.body.state || {};
  if (!/^[\p{L}\p{N} _-]{2,18}$/u.test(name)) return res.status(400).json({ error: "Name: 2–18 Zeichen." });
  const key = name.toLowerCase();
  const old = db.players[key] || {};
  const safe = {
    name, level: Math.max(1, Math.min(999, Number(state.level) || old.level || 1)),
    xp: Math.max(0, Math.min(1e9, Number(state.xp) || 0)),
    coins: Math.max(0, Math.min(1e9, Number(state.coins) || 0)),
    harvests: Math.max(0, Math.min(1e9, Number(state.harvests) || 0)),
    farm: state.farm && typeof state.farm === "object" ? state.farm : (old.farm || {}),
    inventory: state.inventory && typeof state.inventory === "object" ? state.inventory : (old.inventory || {}),
    updatedAt: Date.now()
  };
  db.players[key] = safe; save(); res.json({ ok: true, player: safe });
});

const questionBank = [
  ["Was erklärt die Zeichen auf einer Karte?",["Legende","Register","Massstab","Inhaltsverzeichnis"],0],
  ["Welche Karte zeigt Klimaregionen?",["Klimakarte","Stadtplan","Strassenkarte","Seekarte"],0],
  ["Brasília ist die Hauptstadt von …",["Brasilien","Peru","Chile","Argentinien"],0],
  ["Der Sambesi ist …",["ein Fluss","ein Gebirge","eine Insel","eine Stadt"],0],
  ["Welche Karte zeigt die Uhrzeit in Regionen?",["Zeitzonenkarte","Reliefkarte","Vegetationskarte","Wirtschaftskarte"],0],
  ["Aconcagua ist …",["ein Berg der Anden","ein Fluss","eine Stadt","eine Insel"],0],
  ["Tasmanien gehört zu …",["Australien","Kanada","Japan","Mali"],0],
  ["Timbuktu liegt in …",["Mali","Brasilien","Norwegen","Indien"],0],
  ["Welcher Kontinent liegt rund um den Südpol?",["Antarktika","Europa","Asien","Afrika"],0],
  ["Was zeigt eine physische Karte?",["Landschaftsformen","Wahlresultate","Sprachen","Bevölkerungsalter"],0]
];
let waiting = null;
const games = new Map();
function sendQuestion(g) {
  if (g.index >= g.questions.length) {
    const a=g.scores[0], b=g.scores[1];
    const msg = a===b ? "Unentschieden!" : g.names[a>b?0:1]+" gewinnt!";
    io.to(g.room).emit("duel:end", { message: msg, scores:g.scores });
    db.duelsPlayed++; save(); games.delete(g.room); return;
  }
  const q=g.questions[g.index];
  g.answered.clear();
  io.to(g.room).emit("duel:question", { number:g.index+1, total:g.questions.length, question:q[0], answers:q[1] });
}
function pair(a,b) {
  const room="battle-"+a.id+"-"+b.id;
  const g={room,ids:[a.id,b.id],names:[a.data.name,b.data.name],scores:[0,0],index:0,answered:new Set(),
    questions:[...questionBank].sort(()=>Math.random()-.5).slice(0,7)};
  games.set(room,g); a.join(room); b.join(room); a.data.room=room; b.data.room=room;
  a.emit("duel:matched",{opponent:b.data.name}); b.emit("duel:matched",{opponent:a.data.name});
  sendQuestion(g);
}
io.on("connection", socket => {
  socket.on("profile:set", data => { socket.data.name=cleanName(data && data.name); });
  socket.on("duel:queue", data => {
    socket.data.name=cleanName(data && data.name);
    if(waiting && waiting.connected && waiting.id!==socket.id) { const other=waiting; waiting=null; pair(other,socket); }
    else { waiting=socket; socket.emit("duel:waiting"); }
  });
  socket.on("duel:answer", data => {
    const g=games.get(socket.data.room); if(!g || g.answered.has(socket.id)) return;
    const idx=g.ids.indexOf(socket.id); if(idx<0) return;
    g.answered.add(socket.id);
    const q=g.questions[g.index];
    const correct=Number(data && data.choice)===q[2];
    if(correct) g.scores[idx]++;
    socket.emit("duel:feedback",{correct,correctIndex:q[2]});
    io.to(g.room).emit("duel:scores",{scores:g.scores,names:g.names});
    if(g.answered.size===2) { g.index++; setTimeout(()=>sendQuestion(g),1100); }
  });
  socket.on("duel:leave",()=>leave(socket));
  socket.on("disconnect",()=>leave(socket));
});
function leave(s) {
  if(waiting && waiting.id===s.id) waiting=null;
  const room=s.data.room; if(!room) return;
  const g=games.get(room);
  if(g) { s.to(room).emit("duel:left"); games.delete(room); }
  s.leave(room); s.data.room=null;
}
server.listen(PORT,"0.0.0.0",()=>console.log("Atlas Farm Studio on "+PORT));
