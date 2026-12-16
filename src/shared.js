/* ===== Shared logic (page + GitHub history script use the same copy) ===== */
// Leagues to ignore completely.
const BLOCKED = new Set(["NHLSZN", "NFLSZN", "KBO", "NPB"]);

const ESPORTS = {
  LOL:["lol","league of legends"], CS2:["cs2","csgo","cs","cs go","counter strike"],
  VAL:["val","valorant"], DOTA2:["dota2","dota","dota 2"], COD:["cod","call of duty"],
  R6:["r6","r6s","rainbow six","rainbow6","siege"], HALO:["halo"], RL:["rl","rocket league"],
  APEX:["apex","apex legends"], ESPORTS:["esports","esport","e sports"]
};
const compact = s => (s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const LEAGUE_LOOKUP = {};
for (const [k,list] of Object.entries(ESPORTS)) for (const a of [k,...list]) LEAGUE_LOOKUP[compact(a)] = k;
function canonLeague(raw){
  const c = compact(raw);
  return LEAGUE_LOOKUP[c] ? {league:LEAGUE_LOOKUP[c], esports:true} : {league:(raw||"?").toUpperCase().replace(/\s+/g,""), esports:false};
}
function normName(s){
  return (s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
    .replace(/[.'\u2019`]/g,"").replace(/[^a-z0-9]+/g," ").replace(/\b(jr|sr|ii|iii|iv)\b/g,"").replace(/\s+/g," ").trim()
    // gamer tags: books swap letters for look-alike numbers (latt1kk = lattykk, s1mple = simple)
    .replace(/[013457]/g,c=>"oieast"["013457".indexOf(c)]).replace(/y/g,"i");
}
const SYN = {passing:"pass",rushing:"rush",receiving:"rec",yds:"yards",yd:"yards",yard:"yards",pts:"points",point:"points",
  reb:"rebounds",rebs:"rebounds",ast:"assists",asts:"assists",maps:"map",games:"map",game:"map",touchdowns:"td",tds:"td",touchdown:"td",hs:"headshots",headshot:"headshots"};
const STOP = new Set(["on","in","the","of","for","ou"]);
const PERIOD = /^(1h|2h|1q|2q|3q|4q|1p|2p|3p)$/;
function normStat(s){
  const t = (s||"").toLowerCase()
    .replace(/\b(first|1st)\s+half\b/g," 1h ").replace(/\b(second|2nd)\s+half\b/g," 2h ")
    .replace(/\b(first|1st)\s+quarter\b/g," 1q ")
    .replace(/\b(first|1st)\s+period\b/g," 1p ").replace(/\b(second|2nd)\s+period\b/g," 2p ").replace(/\b(third|3rd)\s+period\b/g," 3p ")
    .replace(/\bperiod\s*([123])\b/g," $1p ").replace(/\bp([123])\b/g," $1p ")
    .replace(/fantasy\s+(score|points|pts)/g,"fantasy")
    .replace(/\bfs\b/g,"fantasy").replace(/\bks\b/g,"strikeouts").replace(/\bh\s*\+\s*r\s*\+\s*rbis?\b/g,"hits runs rbis")
    .replace(/\brbi\b/g,"rbis").replace(/\btb\b/g,"total bases").replace(/\ber\b/g,"earned runs")
    .replace(/\bstrike[\s_]*outs\b/g,"strikeouts").replace(/\bbat[\s_]+walks\b/g,"walks")
    .replace(/\bthrees?[\s_]+made\b/g,"3 pt made").replace(/\b3[\s-]*pt(rs)?\b/g,"3 pt")
    .replace(/\bhits[\s_]+allowed\b/g,"hits allowed")
    .replace(/(\d+)\s*-\s*(\d+)/g,(m,a,b)=>{a=+a;b=+b; return (b>a&&b-a<10) ? Array.from({length:b-a+1},(_,i)=>a+i).join(" ") : `${a} ${b}`;})
    .replace(/[^a-z0-9]+/g," ").trim();
  const toks = t.split(" ").filter(Boolean).map(w=>SYN[w]||w).filter(w=>!STOP.has(w));
  return [...new Set(toks)].sort().join(" ");
}
// League + normalized name/stat. "NFL1H" on PrizePicks and "1H Pass Yards" on Underdog both land in NFL1H.
function baseOf(r){
  const c = canonLeague(r.leagueRaw);
  let league = c.league, statTxt = r.stat || "";
  const m = c.esports ? null : league.match(/^(.+?)(1H|2H|1Q|2Q|3Q|4Q|1P|2P|3P)$/);
  if (m) statTxt += " " + m[2].toLowerCase();
  const stat = normStat(statTxt);
  const per = c.esports ? null : stat.split(" ").find(t=>PERIOD.test(t));
  if (per && !m) league = league + per.toUpperCase();
  // MLB fantasy score: ignore "hitter"/"pitcher" wording so all apps line up
  let statKey = stat;
  // MLB: drop "hitter"/"pitcher"/"batter" wording (Pitcher Strikeouts = Strikeouts, Hitter Fantasy Score = Fantasy Points)
  if (/^MLB/.test(league)) statKey = stat.split(" ").filter(t=>t!=="hitter"&&t!=="pitcher"&&t!=="batter").join(" ");
  const rawUp = compact(r.leagueRaw).toUpperCase();
  return { league, esports:c.esports, name:normName(r.name), stat:statKey, blocked: BLOCKED.has(rawUp) || BLOCKED.has(league) };
}

/* ---- Devig: turn Underdog's higher/lower multipliers into a fair line ---- */
function invNorm(p){ // Acklam's inverse normal
  const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.3577518672690,-30.66479806614716,2.506628277459239];
  const b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572];
  const c=[-0.007784894002430293,-0.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783];
  const d=[0.007784695709041462,0.3224671290700398,2.445134137142996,3.754408661907416];
  const lo=0.02425;
  if (p<lo){ const q=Math.sqrt(-2*Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if (p>1-lo){ const q=Math.sqrt(-2*Math.log(1-p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  const q=p-0.5, r=q*q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
// Higher payout = less likely. Normalize 1/multiplier into an over probability,
// then move the line to where that bet would be a coin flip.
// oneSided: Underdog prices around 1.0x, so a single side still tells us something.
// Sleeper prices both sides as full payouts (like 1.78x), so it needs both.
function poissonOver(lam, line){ // P(X > line) for a count stat
  const k=Math.floor(line); let term=Math.exp(-lam), cdf=term;
  for(let i=1;i<=k;i++){ term*=lam/i; cdf+=term; }
  return 1-cdf;
}
function solveLambda(line, p){ // mean that makes P(X > line) = p
  let lo=1e-6, hi=Math.max(5, line*4+10);
  for(let i=0;i<60;i++){ const mid=(lo+hi)/2; if(poissonOver(mid,line)<p) lo=mid; else hi=mid; }
  return (lo+hi)/2;
}
function fairLine(line, stat, overMult, underMult, oneSided=true){
  const o = overMult>0 ? overMult : null, u = underMult>0 ? underMult : null;
  let p = null;
  if (o && u){ const a=1/o, b=1/u; p = a/(a+b); }
  else if (oneSided && o) p = 0.5/o;
  else if (oneSided && u) p = 1 - 0.5/u;
  if (p==null || !(line>0)) return null;
  p = Math.min(0.95, Math.max(0.05, p));
  if (Math.abs(p-0.5) < 0.002) return null;
  const big = /yard|fantasy|score/i.test(stat||"");
  let fair;
  if (!big && line < 3){
    // small counts (0.5, 1.5, 2.5): shift by how far the implied average moves from a coin flip
    fair = line + (solveLambda(line,p) - solveLambda(line,0.5));
  } else {
    const sd = big ? 0.3*line : 1.2*Math.sqrt(line);
    fair = line + sd*invNorm(p);
  }
  return Math.round(Math.max(0, fair)*10)/10;
}
/* ===== end shared ===== */