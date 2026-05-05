"use client";
import { useState, useEffect } from "react";

// ─── helpers ─────────────────────────────────────────────────────────────────
const blankMatch = (names, server, ownerIdx) => ({
  players: [
    { name: names[0], sets: [0, 0], matchWins: 0, aces: 0, doubleFaults: 0 },
    { name: names[1], sets: [0, 0], matchWins: 0, aces: 0, doubleFaults: 0 },
  ],
  ownerIdx,          // player whose stats we track
  server,            // who serves first
  currentSet: 0,     // 0 or 1
  inSuperTB: false,
  inTiebreak: false,
  superTB: [0, 0],
  matchOver: false,
  winner: null,
  gameLog: [],
  totalGames: 0,
  nextCourtChange: 1,
  pendingCourtChange: false,
});

function setWinner(sets, pIdx) {
  // returns true if pIdx has won 2 sets
  return sets[pIdx] >= 2;
}

// ─── Component ───────────────────────────────────────────────────────────────
export default function TennisScorer() {
  const [screen, setScreen] = useState("setup"); // setup | playing | analysis
  const [setupNames, setSetupNames] = useState(["Ibrahim", ""]);
  const [setupServer, setSetupServer] = useState(0);
  const [savedWins, setSavedWins] = useState([0, 0]);
  const [match, setMatch] = useState(null);

  // court-change dialog state
  const [ccDialog, setCcDialog] = useState(null);
  // {game1winner, game2winner, aces, dfs, gameNumbers, isSuperTB, superTBwinner}

  const [analysis, setAnalysis] = useState("");
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(null), 2400); };

  // ── start ────────────────────────────────────────────────────────────────────
  const handleStart = () => {
    const n0 = setupNames[0].trim() || "Ibrahim";
    const n1 = setupNames[1].trim() || "Rival";
    const m = blankMatch([n0, n1], setupServer, setupServer);
    m.players[0].matchWins = savedWins[0];
    m.players[1].matchWins = savedWins[1];
    setMatch(m);
    setScreen("playing");
  };

  // ── open court-change dialog ─────────────────────────────────────────────────
  const openCourtChange = () => {
    if (!match || match.matchOver) return;
    const isFirst = match.totalGames === 0;
    // Detect if either player is at set point (one game away from winning the set)
    const s = match.currentSet;
    const p0 = match.players[0].sets[s], p1 = match.players[1].sets[s];
    const setPointPossible = (p0 >= 5 || p1 >= 5); // at 5+ games, next win could close set
    setCcDialog({
      isFirst,
      isSuperTB: match.inSuperTB,
      isTiebreak: match.inTiebreak,
      setPointPossible,
      game1winner: null,
      game2winner: null,
      tiebreakScore: ["", ""],
      superTBscore: ["", ""],
      aces: 0,
      dfs: 0,
    });
  };

  // ── confirm court change ──────────────────────────────────────────────────────
  const confirmCC = () => {
    if (!ccDialog) return;
    const { isFirst, isSuperTB, isTiebreak, game1winner, game2winner,
            tiebreakScore, superTBscore, aces, dfs } = ccDialog;

    // validation
    if (isSuperTB) {
      if (superTBscore[0] === "" || superTBscore[1] === "") { showToast("Ingresá el marcador del Super Tiebreak"); return; }
    } else if (isTiebreak) {
      if (tiebreakScore[0] === "" || tiebreakScore[1] === "") { showToast("Ingresá el marcador del Tiebreak"); return; }
    } else {
      if (game1winner === null) { showToast("Seleccioná quién ganó el juego 1"); return; }
      // game2 is optional when a set might have ended on game1 (setPointPossible)
      if (!isFirst && !ccDialog.setPointPossible && game2winner === null) {
        showToast("Seleccioná quién ganó el juego 2"); return;
      }
    }

    setMatch(prev => {
      const m = JSON.parse(JSON.stringify(prev));
      const owner = m.ownerIdx;
      m.players[owner].aces += aces;
      m.players[owner].doubleFaults += dfs;
      m.pendingCourtChange = false;

      if (isSuperTB) {
        const s0 = parseInt(superTBscore[0]) || 0;
        const s1 = parseInt(superTBscore[1]) || 0;
        const tbWinner = s0 > s1 ? 0 : 1;
        m.gameLog.push({ set: "STB", winner: tbWinner, server: m.server, aces, dfs, score: `${s0}-${s1}` });
        m.players[tbWinner].matchWins++;
        m.matchOver = true;
        m.winner = tbWinner;
        m.superTB = [s0, s1];
        m.inSuperTB = false;
      } else if (isTiebreak) {
        // regular tiebreak (to 7) that ended 6-6 in a set
        const t0 = parseInt(tiebreakScore[0]) || 0;
        const t1 = parseInt(tiebreakScore[1]) || 0;
        const tbWinner = t0 > t1 ? 0 : 1;
        const set = m.currentSet;
        // set score becomes 7-6 for winner
        m.players[tbWinner].sets[set] = 7;
        m.players[1 - tbWinner].sets[set] = 6;
        m.gameLog.push({ set: set + 1, winner: tbWinner, server: m.server, aces, dfs, isTiebreak: true, score: `${t0}-${t1}` });
        m.server = 1 - m.server;
        m.totalGames++;
        m.inTiebreak = false;
        // now check match state after set
        if (m.currentSet < 1) {
          m.currentSet++;
        } else {
          const won0 = m.players[0].sets[0] > m.players[1].sets[0];
          const won1 = m.players[0].sets[1] > m.players[1].sets[1];
          if (won0 === won1) {
            const finalWinner = won0 ? 0 : 1;
            m.matchOver = true; m.winner = finalWinner; m.players[finalWinner].matchWins++;
          } else {
            m.inSuperTB = true;
          }
        }
        m.nextCourtChange = m.totalGames + 2;
      } else {
        // regular game(s)
        const setBeforeGame1 = m.currentSet;
        recordGame(m, game1winner, aces, dfs);
        // Only register game 2 if game 1 didn't close the set or start a tiebreak.
        // If the set changed, game 2 belongs to the new set — it will be asked next court change.
        const setChangedOrTiebreak = m.currentSet !== setBeforeGame1 || m.inTiebreak || m.inSuperTB || m.matchOver;
        if (!isFirst && game2winner !== null && !setChangedOrTiebreak) {
          recordGame(m, game2winner, 0, 0);
        }
      }

      m.pendingCourtChange = false; // always clear after user confirms
      return m;
    });

    setCcDialog(null);
    showToast("Registrado ✓");
  };

  function recordGame(m, winnerIdx, aces, dfs) {
    const set = m.currentSet;
    m.players[winnerIdx].sets[set]++;
    m.gameLog.push({
      set: set + 1,
      gameInSet: m.players[0].sets[set] + m.players[1].sets[set],
      winner: winnerIdx,
      server: m.server,
      aces, dfs,
    });
    m.server = 1 - m.server;
    m.totalGames++;

    const p0 = m.players[0].sets[set], p1 = m.players[1].sets[set];

    // 6-6 in any regular set -> regular tiebreak (to 7), not super tiebreak
    if (p0 === 6 && p1 === 6) {
      m.inTiebreak = true;
      m.pendingCourtChange = true; // court always changes at end of game
      return;
    }

    // set over: 6+ with 2-game lead, or 7-5, or tiebreak result (7-6)
    const setOver = (p0 >= 6 && p0 - p1 >= 2) || p0 === 7 ||
                    (p1 >= 6 && p1 - p0 >= 2) || p1 === 7;

    if (setOver) {
      // always change court when a set ends
      m.pendingCourtChange = true;
      m.nextCourtChange = m.totalGames + 2; // reset schedule from here
      if (m.currentSet < 1) {
        m.currentSet++;
      } else {
        const won0 = m.players[0].sets[0] > m.players[1].sets[0];
        const won1 = m.players[0].sets[1] > m.players[1].sets[1];
        if (won0 === won1) {
          // same player won both sets -> match over
          const finalWinner = won0 ? 0 : 1;
          m.matchOver = true;
          m.winner = finalWinner;
          m.players[finalWinner].matchWins++;
        } else {
          // 1 set each -> super tiebreak
          m.inSuperTB = true;
        }
      }
      return;
    }

    // normal mid-set game — check regular court-change schedule
    if (m.totalGames >= m.nextCourtChange) {
      m.pendingCourtChange = true;
      m.nextCourtChange = m.totalGames + 2;
    }
  }

  // ── go to analysis screen (offline — charts only) ────────────────────────────
  const goToAnalysis = () => {
    if (!match) return;
    setAnalysis("");
    setAnalysisLoading(false);
    setScreen("analysis");
  };

  // ── AI text analysis (needs internet) ────────────────────────────────────────
  const runAnalysis = async () => {
    if (!match) return;
    setAnalysisLoading(true);
    setAnalysis("");

    const owner = match.players[match.ownerIdx];
    const rival = match.players[1 - match.ownerIdx];
    const log = match.gameLog;
    const totalGames = log.length;
    const ownerGamesWon = log.filter(g => g.winner === match.ownerIdx).length;
    const ownerServeGames = log.filter(g => g.server === match.ownerIdx);
    const ownerServeWins = ownerServeGames.filter(g => g.winner === match.ownerIdx).length;
    const ownerReturnGames = log.filter(g => g.server !== match.ownerIdx);
    const ownerReturnWins = ownerReturnGames.filter(g => g.winner === match.ownerIdx).length;

    const prompt = `Eres un entrenador de tenis experto. Analiza el siguiente partido de tenis y dame un análisis detallado en español, especialmente enfocado en cómo las dobles faltas afectaron el rendimiento del jugador.

DATOS DEL PARTIDO:
Jugador analizado: ${owner.name}
Rival: ${rival.name}

ESTADÍSTICAS GENERALES:
- Aces de ${owner.name}: ${owner.aces}
- Dobles faltas de ${owner.name}: ${owner.doubleFaults}
- Juegos ganados: ${ownerGamesWon} de ${totalGames}
- Juegos ganados al saque: ${ownerServeWins} de ${ownerServeGames.length}
- Juegos ganados al resto: ${ownerReturnWins} de ${ownerReturnGames.length}

SETS:
- Set 1: ${owner.name} ${match.players[match.ownerIdx].sets[0]} - ${match.players[1-match.ownerIdx].sets[0]} ${rival.name}
- Set 2: ${owner.name} ${match.players[match.ownerIdx].sets[1]} - ${match.players[1-match.ownerIdx].sets[1]} ${rival.name}
${match.inSuperTB || match.superTB ? `- Super Tiebreak: ${match.superTB[0]}-${match.superTB[1]}` : ""}

REGISTRO JUEGO POR JUEGO:
${log.map((g, i) => `Juego ${i+1} (Set ${g.set}): Ganó ${match.players[g.winner].name} | Sacaba ${match.players[g.server].name} | Aces: ${g.aces||0} | Dobles faltas: ${g.dfs||0}`).join("\n")}

Por favor analiza:
1. **Impacto de las dobles faltas**: ¿En qué momentos ocurrieron y cómo afectaron el resultado?
2. **Rendimiento al saque vs resto**: ¿Cuál fue la diferencia?
3. **Puntos clave del partido**: ¿Qué juegos fueron determinantes?
4. **Recomendaciones concretas**: ¿Qué debe mejorar ${owner.name} en el saque?
5. **Conclusión general**: ¿Qué fue lo mejor y lo peor del partido?

Sé específico, usa los datos reales del partido y da consejos prácticos. Formato claro con secciones.`;

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const data = await res.json();
      const text = data.content?.map(b => b.text || "").join("") || "No se pudo generar el análisis.";
      setAnalysis(text);
    } catch (e) {
      setAnalysis("Error al conectar con el análisis. Intentá de nuevo.");
    }
    setAnalysisLoading(false);
  };

  // auto-open dialog when pendingCourtChange is flagged by recordGame
  useEffect(() => {
    if (match?.pendingCourtChange && !ccDialog) {
      openCourtChange();
      setMatch(prev => ({ ...prev, pendingCourtChange: false }));
    }
  }, [match?.pendingCourtChange]);

  const goNewMatch = () => {
    if (match) {
      setSavedWins([match.players[0].matchWins, match.players[1].matchWins]);
      setSetupNames([match.players[0].name, match.players[1].name]);
    }
    setSetupServer(0);
    setCcDialog(null);
    setAnalysis("");
    setScreen("setup");
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // SHARED STYLES
  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@400;500&display=swap');
    *{box-sizing:border-box;}
    .si{background:#0d0d14;border:1px solid #2a2a3a;color:#f0ece0;padding:12px 16px;
      font-size:20px;font-family:'Bebas Neue',sans-serif;letter-spacing:2px;border-radius:2px;
      outline:none;width:100%;transition:border-color .15s;}
    .si:focus{border-color:#7cb87c;}
    .btn{border:none;cursor:pointer;font-family:'Bebas Neue',sans-serif;letter-spacing:3px;border-radius:2px;transition:all .13s;}
    .btn:hover{filter:brightness(1.1);}
    .btn:active{transform:scale(.97);}
    .ghost{background:transparent;border:1px solid #2a2a3a;color:#888;}
    .ghost:hover{border-color:#555;color:#aaa;}
    .winner-btn{border:2px solid transparent;border-radius:3px;padding:12px 0;cursor:pointer;
      font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:3px;transition:all .13s;flex:1;text-align:center;}
    .winner-btn:hover{opacity:.85;}
    .pulse{animation:pulse 1.8s ease-in-out infinite;}
    @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
    .analysis-body h2{font-family:'Bebas Neue',sans-serif;letter-spacing:3px;color:#7cb87c;font-size:18px;margin:20px 0 6px;}
    .analysis-body strong{color:#e8c84a;}
    .analysis-body p{margin:6px 0;line-height:1.6;}
    .analysis-body ul{margin:4px 0 8px 16px;}
    .analysis-body li{margin:3px 0;line-height:1.5;}
  `;

  const bg = {
    minHeight:"100vh", background:"#0a0a0f",
    fontFamily:"'Bebas Neue','Impact',sans-serif",
    display:"flex", flexDirection:"column", alignItems:"center",
    padding:"32px 16px", color:"#f0ece0", position:"relative", overflow:"hidden",
  };
  const courtBg = { position:"fixed",inset:0,zIndex:0,background:"radial-gradient(ellipse at 50% 20%,#1a2a1a 0%,#0a0a0f 60%)",pointerEvents:"none" };

  // ═══════════════ SETUP ════════════════════════════════════════════════════
  if (screen === "setup") {
    const n0 = setupNames[0].trim() || "Ibrahim";
    const n1 = setupNames[1].trim() || "Rival";
    return (
      <div style={{ ...bg, justifyContent:"center" }}>
        <style>{css}</style>
        <div style={courtBg} />
        <div style={{ position:"relative",zIndex:1,width:"100%",maxWidth:400 }}>
          <div style={{ textAlign:"center",marginBottom:36 }}>
            <div style={{ fontSize:11,letterSpacing:6,color:"#7cb87c",fontFamily:"'DM Mono',monospace",marginBottom:6 }}>TENNIS LIVE SCORE</div>
            <div style={{ fontSize:42,letterSpacing:4,lineHeight:1 }}>NUEVO PARTIDO</div>
            {(savedWins[0]>0||savedWins[1]>0)&&(
              <div style={{ marginTop:8,fontSize:11,color:"#555",fontFamily:"'DM Mono',monospace",letterSpacing:2 }}>
                VICTORIAS — {n0}: {savedWins[0]} | {n1}: {savedWins[1]}
              </div>
            )}
          </div>

          {[0,1].map(i=>(
            <div key={i} style={{ marginBottom:20 }}>
              <div style={{ fontSize:11,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:6 }}>JUGADOR {i+1}</div>
              <input className="si" placeholder={i===0?"Ibrahim":"Rival"} value={setupNames[i]}
                onChange={e=>setSetupNames(p=>{const n=[...p];n[i]=e.target.value;return n;})}
                onKeyDown={e=>e.key==="Enter"&&i===1&&handleStart()} />
            </div>
          ))}

          <div style={{ marginBottom:28 }}>
            <div style={{ fontSize:11,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:10 }}>¿QUIÉN SACA PRIMERO?</div>
            <div style={{ display:"flex",gap:12 }}>
              {[0,1].map(i=>(
                <button key={i} onClick={()=>setSetupServer(i)} style={{
                  flex:1,padding:"14px 0",border:`2px solid ${setupServer===i?"#7cb87c":"#2a2a3a"}`,
                  background:setupServer===i?"#1c2e1c":"transparent",
                  color:setupServer===i?"#7cb87c":"#555",
                  fontSize:14,letterSpacing:3,cursor:"pointer",
                  fontFamily:"'Bebas Neue',sans-serif",borderRadius:2,transition:"all .13s",
                }}>
                  {i===0?n0:n1}{setupServer===i&&" ●"}
                </button>
              ))}
            </div>
          </div>

          <button className="btn" onClick={handleStart} style={{
            width:"100%",background:"#7cb87c",color:"#0a0a0f",padding:"18px",fontSize:18,letterSpacing:5,
          }}>INICIAR PARTIDO</button>
        </div>
      </div>
    );
  }

  // ═══════════════ ANALYSIS ═════════════════════════════════════════════════
  if (screen === "analysis" && match) {
    const owner = match.players[match.ownerIdx];
    const log = match.gameLog;

    // ── chart data ──────────────────────────────────────────────────────────
    const totalAces = owner.aces;
    const totalDFs  = owner.doubleFaults;
    const totalServeGames  = log.filter(g => g.server === match.ownerIdx).length;
    const totalReturnGames = log.filter(g => g.server !== match.ownerIdx).length;
    const serveWins  = log.filter(g => g.server === match.ownerIdx && g.winner === match.ownerIdx).length;
    const returnWins = log.filter(g => g.server !== match.ownerIdx && g.winner === match.ownerIdx).length;
    const serveLosses  = totalServeGames - serveWins;
    const returnLosses = totalReturnGames - returnWins;

    // group aces+DFs by court-change block (every 2 games)
    const blocks = [];
    for (let i = 0; i < log.length; i += 2) {
      const g1 = log[i], g2 = log[i + 1];
      blocks.push({
        label: `J${i+1}${g2?`-${i+2}`:""}`,
        aces: (g1?.aces||0) + (g2?.aces||0),
        dfs:  (g1?.dfs||0)  + (g2?.dfs||0),
      });
    }

    const maxBar = Math.max(1, ...blocks.map(b => Math.max(b.aces, b.dfs)));

    // ── SVG bar chart: aces vs DFs per block ────────────────────────────────
    const BAR_W = 28, GAP = 8, PAD_L = 28, PAD_B = 28, CHART_H = 120;
    const chartW = Math.max(260, blocks.length * (BAR_W * 2 + GAP + 10) + PAD_L + 10);

    // ── donut chart: serve win % ────────────────────────────────────────────
    function Donut({ wins, total, color, label }) {
      const pct = total === 0 ? 0 : wins / total;
      const r = 38, cx = 50, cy = 50, stroke = 10;
      const circ = 2 * Math.PI * r;
      const dash = pct * circ;
      return (
        <div style={{ textAlign:"center", flex:1 }}>
          <svg width={100} height={100} viewBox="0 0 100 100">
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1a1a28" strokeWidth={stroke}/>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
              strokeDasharray={`${dash} ${circ}`}
              strokeDashoffset={circ / 4}
              strokeLinecap="round"
              style={{ transition:"stroke-dasharray .6s ease" }}/>
            <text x={cx} y={cy-4} textAnchor="middle" fill="#f0ece0"
              style={{ fontSize:16, fontFamily:"'Bebas Neue',sans-serif", letterSpacing:1 }}>
              {total===0?"—":`${Math.round(pct*100)}%`}
            </text>
            <text x={cx} y={cy+13} textAnchor="middle" fill="#555"
              style={{ fontSize:9, fontFamily:"'DM Mono',monospace" }}>
              {wins}/{total}
            </text>
          </svg>
          <div style={{ fontSize:10,letterSpacing:2,color:"#555",fontFamily:"'DM Mono',monospace",marginTop:2 }}>{label}</div>
        </div>
      );
    }

    return (
      <div style={{ ...bg, justifyContent:"flex-start" }}>
        <style>{css}</style>
        <div style={courtBg} />
        <div style={{ position:"relative",zIndex:1,width:"100%",maxWidth:540 }}>

          {/* title */}
          <div style={{ textAlign:"center",marginBottom:22 }}>
            <div style={{ fontSize:11,letterSpacing:6,color:"#7cb87c",fontFamily:"'DM Mono',monospace",marginBottom:6 }}>ANÁLISIS POST-PARTIDO</div>
            <div style={{ fontSize:34,letterSpacing:4 }}>{owner.name}</div>
          </div>

          {/* ── CARD: totals summary ── */}
          <div style={{ background:"#111118",border:"1px solid #1a1a28",borderRadius:4,padding:"16px 20px",marginBottom:14 }}>
            <div style={{ fontSize:10,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:14 }}>RESUMEN DE SAQUE</div>
            <div style={{ display:"flex",justifyContent:"space-around" }}>
              {[["ACES",totalAces,"#e8c84a"],["D.FALTAS",totalDFs,"#e05050"],["RATIO",totalAces+totalDFs===0?"—":`${((totalAces/(totalAces+totalDFs||1))*100).toFixed(0)}%`,"#7cb87c"]].map(([l,v,c])=>(
                <div key={l} style={{ textAlign:"center" }}>
                  <div style={{ fontSize:38,color:c,lineHeight:1 }}>{v}</div>
                  <div style={{ fontSize:9,letterSpacing:2,color:"#555",fontFamily:"'DM Mono',monospace",marginTop:4 }}>{l}</div>
                </div>
              ))}
            </div>
            {/* ratio bar */}
            {(totalAces+totalDFs)>0&&(
              <div style={{ marginTop:16 }}>
                <div style={{ display:"flex",height:8,borderRadius:4,overflow:"hidden",gap:2 }}>
                  <div style={{ flex:totalAces,background:"#e8c84a",borderRadius:"4px 0 0 4px",transition:"flex .5s" }}/>
                  <div style={{ flex:totalDFs,background:"#e05050",borderRadius:"0 4px 4px 0",transition:"flex .5s" }}/>
                </div>
                <div style={{ display:"flex",justifyContent:"space-between",marginTop:6,fontSize:9,color:"#555",fontFamily:"'DM Mono',monospace",letterSpacing:1 }}>
                  <span style={{ color:"#e8c84a" }}>● ACES</span>
                  <span style={{ color:"#e05050" }}>DOBLES FALTAS ●</span>
                </div>
              </div>
            )}
          </div>

          {/* ── CARD: donut charts serve vs return ── */}
          <div style={{ background:"#111118",border:"1px solid #1a1a28",borderRadius:4,padding:"16px 20px",marginBottom:14 }}>
            <div style={{ fontSize:10,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:14 }}>JUEGOS GANADOS</div>
            <div style={{ display:"flex",justifyContent:"space-around" }}>
              <Donut wins={serveWins}  total={totalServeGames}  color="#7cb87c" label="AL SAQUE" />
              <Donut wins={returnWins} total={totalReturnGames} color="#e8c84a" label="AL RESTO" />
            </div>
          </div>

          {/* ── CARD: bar chart aces/DFs per block ── */}
          {blocks.length > 0 && (
            <div style={{ background:"#111118",border:"1px solid #1a1a28",borderRadius:4,padding:"16px 20px",marginBottom:14,overflowX:"auto" }}>
              <div style={{ fontSize:10,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:4 }}>ACES Y DOBLES FALTAS POR CAMBIO DE CANCHA</div>
              <div style={{ display:"flex",gap:14,fontSize:9,color:"#555",fontFamily:"'DM Mono',monospace",letterSpacing:1,marginBottom:12 }}>
                <span style={{ color:"#e8c84a" }}>■ ACES</span>
                <span style={{ color:"#e05050" }}>■ D.FALTAS</span>
              </div>
              <svg width="100%" viewBox={`0 0 ${chartW} ${CHART_H + PAD_B}`} style={{ overflow:"visible" }}>
                {/* horizontal grid lines */}
                {[0,0.25,0.5,0.75,1].map(t=>{
                  const y = CHART_H - t * CHART_H;
                  const val = Math.round(t * maxBar);
                  return (
                    <g key={t}>
                      <line x1={PAD_L} y1={y} x2={chartW} y2={y} stroke="#1a1a28" strokeWidth={1}/>
                      {val>0&&<text x={PAD_L-4} y={y+4} textAnchor="end" fill="#444"
                        style={{ fontSize:8,fontFamily:"'DM Mono',monospace" }}>{val}</text>}
                    </g>
                  );
                })}
                {/* bars */}
                {blocks.map((b,i)=>{
                  const x = PAD_L + i*(BAR_W*2+GAP+6);
                  const aceH  = (b.aces/maxBar)*CHART_H;
                  const dfH   = (b.dfs/maxBar)*CHART_H;
                  return (
                    <g key={i}>
                      {/* ace bar */}
                      <rect x={x} y={CHART_H-aceH} width={BAR_W} height={Math.max(aceH,1)}
                        fill="#e8c84a" rx={2} opacity={.85}/>
                      {b.aces>0&&<text x={x+BAR_W/2} y={CHART_H-aceH-4} textAnchor="middle" fill="#e8c84a"
                        style={{ fontSize:9,fontFamily:"'DM Mono',monospace" }}>{b.aces}</text>}
                      {/* df bar */}
                      <rect x={x+BAR_W+2} y={CHART_H-dfH} width={BAR_W} height={Math.max(dfH,1)}
                        fill="#e05050" rx={2} opacity={.85}/>
                      {b.dfs>0&&<text x={x+BAR_W+2+BAR_W/2} y={CHART_H-dfH-4} textAnchor="middle" fill="#e05050"
                        style={{ fontSize:9,fontFamily:"'DM Mono',monospace" }}>{b.dfs}</text>}
                      {/* label */}
                      <text x={x+BAR_W+1} y={CHART_H+PAD_B-8} textAnchor="middle" fill="#444"
                        style={{ fontSize:8,fontFamily:"'DM Mono',monospace" }}>{b.label}</text>
                    </g>
                  );
                })}
                {/* base line */}
                <line x1={PAD_L} y1={CHART_H} x2={chartW} y2={CHART_H} stroke="#2a2a3a" strokeWidth={1.5}/>
              </svg>
            </div>
          )}

          {/* ── CARD: AI analysis text ── */}
          <div style={{ background:"#111118",border:"1px solid #1a1a28",borderRadius:4,padding:"16px 20px",marginBottom:16 }}>
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14 }}>
              <div style={{ fontSize:10,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace" }}>ANÁLISIS IA</div>
              <div style={{ fontSize:9,letterSpacing:1,color:"#3a4a3a",fontFamily:"'DM Mono',monospace" }}>⚡ REQUIERE CONEXIÓN</div>
            </div>

            {!analysisLoading&&!analysis&&(
              <div style={{ textAlign:"center",padding:"16px 0 8px" }}>
                <div style={{ fontSize:11,color:"#444",fontFamily:"'DM Mono',monospace",letterSpacing:1,marginBottom:16,lineHeight:1.6 }}>
                  Genera un análisis detallado de tu saque,<br/>rendimiento y recomendaciones con IA.
                </div>
                <button className="btn" onClick={runAnalysis} style={{ background:"#e8c84a",color:"#0a0a0f",padding:"14px 28px",fontSize:14,letterSpacing:4 }}>
                  GENERAR ANÁLISIS IA
                </button>
              </div>
            )}

            {analysisLoading&&(
              <div style={{ textAlign:"center",padding:"32px 0" }}>
                <div className="pulse" style={{ fontSize:13,letterSpacing:4,color:"#7cb87c",fontFamily:"'DM Mono',monospace" }}>
                  ANALIZANDO...
                </div>
                <div style={{ marginTop:8,fontSize:11,color:"#3a3a4a",fontFamily:"'DM Mono',monospace" }}>
                  Procesando estadísticas de saque
                </div>
              </div>
            )}

            {!analysisLoading&&analysis&&(
              <>
                <div className="analysis-body" style={{ fontSize:13,color:"#c8c0b0",lineHeight:1.75,fontFamily:"'DM Mono',monospace",letterSpacing:.3 }}
                  dangerouslySetInnerHTML={{ __html: analysis
                    .replace(/\*\*(.*?)\*\*/g,"<strong>$1</strong>")
                    .replace(/^#{1,3} (.*)/gm,"<h2>$1</h2>")
                    .replace(/^\d+\. (.*)/gm,"<p>• $1</p>")
                    .replace(/^- (.*)/gm,"<p>• $1</p>")
                    .replace(/\n\n/g,"<br/>")
                  }} />
                <div style={{ marginTop:16,textAlign:"right" }}>
                  <button className="btn ghost" onClick={runAnalysis} style={{ padding:"8px 16px",fontSize:11 }}>↻ REGENERAR</button>
                </div>
              </>
            )}
          </div>

          {/* nav buttons */}
          <div style={{ display:"flex",gap:10,flexWrap:"wrap",justifyContent:"center",marginBottom:24 }}>
            <button className="btn ghost" onClick={()=>setScreen("playing")} style={{ padding:"10px 20px",fontSize:12,color:"#aaa" }}>
              ← VOLVER
            </button>
            <button className="btn" onClick={goNewMatch} style={{ background:"#7cb87c",color:"#0a0a0f",padding:"10px 20px",fontSize:12 }}>
              NUEVO PARTIDO
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ═══════════════ PLAYING ══════════════════════════════════════════════════
  const { players, ownerIdx, server, matchOver, winner, inSuperTB, currentSet, superTB } = match;
  const setScores = players.map(p => p.sets);

  return (
    <div style={{ ...bg, justifyContent:"flex-start" }}>
      <style>{css}</style>
      <div style={courtBg} />
      <div style={{ position:"fixed",inset:0,zIndex:0,opacity:.04,
        backgroundImage:"repeating-linear-gradient(0deg,#fff 0,#fff 1px,transparent 1px,transparent 40px),repeating-linear-gradient(90deg,#fff 0,#fff 1px,transparent 1px,transparent 40px)",
        pointerEvents:"none" }} />

      {/* Title */}
      <div style={{ position:"relative",zIndex:1,textAlign:"center",marginBottom:18 }}>
        <div style={{ fontSize:11,letterSpacing:6,color:"#7cb87c",fontFamily:"'DM Mono',monospace",marginBottom:4 }}>TENNIS LIVE SCORE</div>
        <div style={{ fontSize:30,letterSpacing:4,color:"#e8e0c8" }}>MARCADOR EN VIVO</div>
        <div style={{ fontSize:11,color:"#555",fontFamily:"'DM Mono',monospace",letterSpacing:2,marginTop:2 }}>
          {inSuperTB ? <span className="pulse" style={{color:"#e8c84a"}}>● SUPER TIEBREAK</span> : `SET ${currentSet+1}`}
          <span style={{ marginLeft:10,color:"#2a2a3a" }}>· {match.totalGames} juegos</span>
        </div>
      </div>

      {/* Scoreboard */}
      <div style={{ position:"relative",zIndex:1,width:"100%",maxWidth:520,
        background:"#111118",borderRadius:4,border:"1px solid #2a2a3a",
        boxShadow:"0 20px 60px rgba(0,0,0,.8)",overflow:"hidden",marginBottom:14 }}>

        {/* header */}
        <div style={{ display:"grid",gridTemplateColumns:"1fr 80px 80px",
          background:"#0d0d14",borderBottom:"1px solid #1a1a28",padding:"8px 18px",gap:4 }}>
          <div style={{ fontSize:10,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace" }}>JUGADOR</div>
          <div style={{ fontSize:10,letterSpacing:2,color:"#555",textAlign:"center",fontFamily:"'DM Mono',monospace" }}>SET 1</div>
          <div style={{ fontSize:10,letterSpacing:2,color:"#555",textAlign:"center",fontFamily:"'DM Mono',monospace" }}>SET 2</div>
        </div>

        {players.map((p,pIdx)=>{
          const isWinner = matchOver && winner === pIdx;
          return (
            <div key={pIdx} style={{
              display:"grid",gridTemplateColumns:"1fr 80px 80px",
              padding:"0 18px",minHeight:68,alignItems:"center",gap:4,
              borderBottom:pIdx===0?"1px solid #1a1a28":"none",
              background:isWinner?"rgba(124,184,124,.07)":"transparent",
            }}>
              <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                <div style={{
                  width:8,height:8,borderRadius:"50%",flexShrink:0,
                  background:server===pIdx?"#e8c84a":"transparent",
                  border:server===pIdx?"none":"1px solid #2a2a3a",
                  boxShadow:server===pIdx?"0 0 8px #e8c84a66":"none",
                }} />
                <div>
                  <div style={{ fontSize:22,letterSpacing:2,color:isWinner?"#7cb87c":"#e8e0c8",lineHeight:1 }}>
                    {p.name}{isWinner&&" 🏆"}
                  </div>
                  {pIdx===ownerIdx&&(
                    <div style={{ fontSize:9,color:"#3a5a3a",fontFamily:"'DM Mono',monospace",letterSpacing:1,marginTop:2 }}>
                      A:{p.aces} DF:{p.doubleFaults}
                    </div>
                  )}
                </div>
              </div>
              {[0,1].map(s=>{
                const g = p.sets[s], og = players[1-pIdx].sets[s];
                const won = matchOver ? g > og : false;
                return (
                  <div key={s} style={{ textAlign:"center",fontSize:36,
                    color: won?"#7cb87c": currentSet===s&&!matchOver?"#f0ece0":"#444",
                    fontWeight: won?"bold":"normal" }}>
                    {g}
                  </div>
                );
              })}
            </div>
          );
        })}

        {/* super tiebreak score display */}
        {inSuperTB&&(
          <div style={{ background:"#0d0d14",borderTop:"1px solid #1a1a28",padding:"12px 18px",
            display:"flex",alignItems:"center",justifyContent:"center",gap:20 }}>
            <div style={{ fontSize:11,color:"#e8c84a",fontFamily:"'DM Mono',monospace",letterSpacing:3 }}>SUPER TIEBREAK</div>
            <div style={{ fontSize:28,color:"#e8e0c8",fontFamily:"'DM Mono',monospace" }}>
              {superTB[0]} — {superTB[1]}
            </div>
          </div>
        )}
      </div>

      {/* Stats card */}
      <div style={{ position:"relative",zIndex:1,width:"100%",maxWidth:520,
        background:"#111118",border:"1px solid #1a1a28",borderRadius:4,padding:"14px 20px",marginBottom:14 }}>
        <div style={{ fontSize:10,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:12 }}>
          {players[ownerIdx].name.toUpperCase()} — ESTADÍSTICAS
        </div>
        <div style={{ display:"flex",justifyContent:"space-around" }}>
          {[["ACES",players[ownerIdx].aces,"#e8c84a"],["D.FALTAS",players[ownerIdx].doubleFaults,"#e05050"],["VICTORIAS",players[ownerIdx].matchWins,"#7cb87c"]].map(([l,v,c])=>(
            <div key={l} style={{ textAlign:"center" }}>
              <div style={{ fontSize:36,color:c,lineHeight:1 }}>{v}</div>
              <div style={{ fontSize:9,letterSpacing:2,color:"#555",fontFamily:"'DM Mono',monospace",marginTop:4 }}>{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Main action */}
      {!matchOver ? (
        <div style={{ position:"relative",zIndex:1,width:"100%",maxWidth:520,marginBottom:14 }}>
          <button className="btn" onClick={openCourtChange} style={{
            width:"100%",background:"#1a2e1a",border:"2px solid #7cb87c",color:"#7cb87c",
            padding:"20px",fontSize:16,letterSpacing:5,
          }}>
            ⇄ CAMBIO DE CANCHA
          </button>
          <div style={{ fontSize:10,color:"#3a4a3a",fontFamily:"'DM Mono',monospace",textAlign:"center",marginTop:6,letterSpacing:2 }}>
            TOCA AL LLEGAR A LA BANCA
          </div>
        </div>
      ) : (
        <div style={{ position:"relative",zIndex:1,width:"100%",maxWidth:520,marginBottom:14,textAlign:"center",
          padding:"20px",background:"rgba(124,184,124,.08)",border:"1px solid rgba(124,184,124,.25)",borderRadius:4 }}>
          <div style={{ fontSize:11,letterSpacing:4,color:"#7cb87c",fontFamily:"'DM Mono',monospace",marginBottom:4 }}>PARTIDO FINALIZADO</div>
          <div style={{ fontSize:30,letterSpacing:4,color:"#7cb87c",marginBottom:16 }}>🏆 {players[winner].name}</div>
          <button className="btn" onClick={goToAnalysis} style={{
            width:"100%",background:"#e8c84a",color:"#0a0a0f",padding:"16px",fontSize:15,letterSpacing:4,marginBottom:10,
          }}>
            📊 VER ANÁLISIS Y GRÁFICAS
          </button>
          <button className="btn ghost" onClick={goNewMatch} style={{ width:"100%",padding:"12px",fontSize:13 }}>
            NUEVO PARTIDO
          </button>
        </div>
      )}

      {/* Secondary actions */}
      <div style={{ position:"relative",zIndex:1,display:"flex",gap:10,flexWrap:"wrap",justifyContent:"center" }}>
        {matchOver&&(
          <button className="btn" onClick={goToAnalysis} style={{ background:"#e8c84a",color:"#0a0a0f",padding:"9px 18px",fontSize:12 }}>
            📊 ANÁLISIS
          </button>
        )}
        <button className="btn ghost" onClick={goNewMatch} style={{ padding:"9px 18px",fontSize:12 }}>
          NUEVO PARTIDO
        </button>
      </div>

      {/* ── Court Change Dialog ── */}
      {ccDialog&&(
        <div style={{ position:"fixed",inset:0,zIndex:100,background:"rgba(0,0,0,.92)",
          display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
          <div style={{ background:"#111118",border:"1px solid #2a2a3a",borderRadius:4,
            width:"100%",maxWidth:400,boxShadow:"0 30px 80px rgba(0,0,0,.95)",overflow:"hidden" }}>

            {/* dialog header */}
            <div style={{ background:"#0d0d14",padding:"16px 20px",borderBottom:"1px solid #1a1a28" }}>
              <div style={{ fontSize:11,letterSpacing:4,color:"#7cb87c",fontFamily:"'DM Mono',monospace",marginBottom:2 }}>CAMBIO DE CANCHA</div>
              <div style={{ fontSize:24,letterSpacing:3 }}>
                {ccDialog.isSuperTB ? "SUPER TIEBREAK" : ccDialog.isTiebreak ? "TIEBREAK" : ccDialog.isFirst ? "PRIMER JUEGO" : "DOS JUEGOS"}
              </div>
            </div>

            <div style={{ padding:"20px" }}>

              {/* SUPER TIEBREAK mode */}
              {ccDialog.isSuperTB&&(
                <div style={{ marginBottom:20 }}>
                  <div style={{ fontSize:11,letterSpacing:3,color:"#e8c84a",fontFamily:"'DM Mono',monospace",marginBottom:12 }}>MARCADOR FINAL — SUPER TIEBREAK (a 10)</div>
                  <div style={{ display:"flex",alignItems:"center",gap:12 }}>
                    {players.map((p,i)=>(
                      <div key={i} style={{ flex:1 }}>
                        <div style={{ fontSize:10,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:6,letterSpacing:2 }}>{p.name.toUpperCase()}</div>
                        <input type="number" min={0} max={99}
                          value={ccDialog.superTBscore[i]}
                          onChange={e=>setCcDialog(d=>{ const s=[...d.superTBscore]; s[i]=e.target.value; return {...d,superTBscore:s}; })}
                          style={{ width:"100%",background:"#0d0d14",border:"1px solid #2a2a3a",color:"#e8c84a",
                            padding:"12px",fontSize:28,fontFamily:"'Bebas Neue',sans-serif",letterSpacing:2,
                            borderRadius:2,outline:"none",textAlign:"center" }} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* REGULAR TIEBREAK mode (6-6 in a set) */}
              {ccDialog.isTiebreak&&!ccDialog.isSuperTB&&(
                <div style={{ marginBottom:20 }}>
                  <div style={{ fontSize:11,letterSpacing:3,color:"#e8c84a",fontFamily:"'DM Mono',monospace",marginBottom:12 }}>MARCADOR FINAL — TIEBREAK (a 7)</div>
                  <div style={{ display:"flex",alignItems:"center",gap:12 }}>
                    {players.map((p,i)=>(
                      <div key={i} style={{ flex:1 }}>
                        <div style={{ fontSize:10,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:6,letterSpacing:2 }}>{p.name.toUpperCase()}</div>
                        <input type="number" min={0} max={99}
                          value={ccDialog.tiebreakScore[i]}
                          onChange={e=>setCcDialog(d=>{ const s=[...d.tiebreakScore]; s[i]=e.target.value; return {...d,tiebreakScore:s}; })}
                          style={{ width:"100%",background:"#0d0d14",border:"1px solid #2a2a3a",color:"#e8c84a",
                            padding:"12px",fontSize:28,fontFamily:"'Bebas Neue',sans-serif",letterSpacing:2,
                            borderRadius:2,outline:"none",textAlign:"center" }} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* REGULAR games */}
              {!ccDialog.isSuperTB&&!ccDialog.isTiebreak&&(
                <>
                  {/* Game 1 */}
                  <GameWinnerPicker
                    label={ccDialog.isFirst ? "¿QUIÉN GANÓ EL JUEGO?" : "¿QUIÉN GANÓ EL JUEGO 1?"}
                    players={players}
                    value={ccDialog.game1winner}
                    onChange={v=>setCcDialog(d=>({...d,game1winner:v}))}
                  />

                  {/* Game 2 (only if not first change) */}
                  {!ccDialog.isFirst&&(
                    <div>
                      <GameWinnerPicker
                        label="¿QUIÉN GANÓ EL JUEGO 2?"
                        players={players}
                        value={ccDialog.game2winner}
                        onChange={v=>setCcDialog(d=>({...d,game2winner:v}))}
                      />
                      {ccDialog.setPointPossible&&(
                        <div style={{ fontSize:10,color:"#555",fontFamily:"'DM Mono',monospace",
                          letterSpacing:1,marginTop:-10,marginBottom:14,lineHeight:1.5 }}>
                          ⚠ Si el juego 1 cerró el set, dejá el juego 2 sin seleccionar —
                          se pedirá en el próximo cambio de cancha.
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Stats — always */}
              <div style={{ borderTop:"1px solid #1a1a28",paddingTop:16,marginTop:4,marginBottom:20 }}>
                <div style={{ fontSize:11,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:14 }}>
                  {players[ownerIdx].name.toUpperCase()} — EN {ccDialog.isFirst||ccDialog.isSuperTB?"ESTE BLOQUE":"ESTOS JUEGOS"}
                </div>
                <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:14 }}>
                  {[["ACES","aces","#e8c84a"],["DOBLES FALTAS","dfs","#e05050"]].map(([lbl,key,clr])=>(
                    <div key={key}>
                      <div style={{ fontSize:10,letterSpacing:2,color:clr,fontFamily:"'DM Mono',monospace",marginBottom:10 }}>{lbl}</div>
                      <div style={{ display:"flex",alignItems:"center",gap:10,justifyContent:"center" }}>
                        <button onClick={()=>setCcDialog(d=>({...d,[key]:Math.max(0,d[key]-1)}))} style={{
                          width:40,height:40,border:"1px solid #2a2a3a",background:"#0d0d14",color:"#888",
                          fontSize:22,cursor:"pointer",borderRadius:2,fontFamily:"'Bebas Neue',sans-serif",
                          transition:"all .12s",
                        }}
                          onMouseOver={e=>{e.currentTarget.style.borderColor=clr;e.currentTarget.style.color=clr;}}
                          onMouseOut={e=>{e.currentTarget.style.borderColor="#2a2a3a";e.currentTarget.style.color="#888";}}
                        >−</button>
                        <div style={{ fontSize:44,color:clr,width:56,textAlign:"center",lineHeight:1 }}>{ccDialog[key]}</div>
                        <button onClick={()=>setCcDialog(d=>({...d,[key]:d[key]+1}))} style={{
                          width:40,height:40,border:"1px solid #2a2a3a",background:"#0d0d14",color:"#888",
                          fontSize:22,cursor:"pointer",borderRadius:2,fontFamily:"'Bebas Neue',sans-serif",
                          transition:"all .12s",
                        }}
                          onMouseOver={e=>{e.currentTarget.style.borderColor=clr;e.currentTarget.style.color=clr;}}
                          onMouseOut={e=>{e.currentTarget.style.borderColor="#2a2a3a";e.currentTarget.style.color="#888";}}
                        >+</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display:"flex",gap:10 }}>
                <button className="btn" onClick={confirmCC} style={{
                  flex:1,background:"#7cb87c",color:"#0a0a0f",padding:"15px",fontSize:15,letterSpacing:3,
                }}>CONFIRMAR</button>
                <button className="btn ghost" onClick={()=>setCcDialog(null)} style={{ padding:"15px 16px",fontSize:15 }}>
                  CANCELAR
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast&&(
        <div style={{ position:"fixed",bottom:28,left:"50%",transform:"translateX(-50%)",zIndex:200,
          background:"#7cb87c",color:"#0a0a0f",padding:"10px 24px",borderRadius:2,
          fontSize:13,letterSpacing:3,fontFamily:"'Bebas Neue',sans-serif",
          boxShadow:"0 8px 24px rgba(0,0,0,.6)" }}>{toast}</div>
      )}
    </div>
  );
}

// ── sub-component: game winner picker ────────────────────────────────────────
function GameWinnerPicker({ label, players, value, onChange }) {
  return (
    <div style={{ marginBottom:18 }}>
      <div style={{ fontSize:11,letterSpacing:3,color:"#555",fontFamily:"'DM Mono',monospace",marginBottom:10 }}>{label}</div>
      <div style={{ display:"flex",gap:10 }}>
        {players.map((p,i)=>{
          const sel = value === i;
          return (
            <button key={i} className="winner-btn" onClick={()=>onChange(i)} style={{
              background: sel?(i===0?"#1c2e1c":"#2e1c1c"):"#0d0d14",
              border: `2px solid ${sel?(i===0?"#7cb87c":"#e07070"):"#2a2a3a"}`,
              color: sel?(i===0?"#7cb87c":"#e07070"):"#555",
            }}>
              {p.name.split(" ")[0].toUpperCase()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
