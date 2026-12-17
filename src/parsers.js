function findArr(j,key){
  if(!j||typeof j!=="object") return null;
  if(Array.isArray(j[key])) return j[key];
  for(const v of Object.values(j)) if(v&&typeof v==="object"&&!Array.isArray(v)){ const r=findArr(v,key); if(r) return r; }
  return null;
}
function parsePP(j){
  const inc={}; for(const x of j.included||[]) inc[`${x.type}:${x.id}`]=x;
  const out=[];
  for(const p of j.data||[]){
    if(p.type!=="projection") continue;
    const a=p.attributes||{};
    if((a.odds_type||"standard").toLowerCase()!=="standard") continue;
    const rel=p.relationships||{};
    const pl=inc[`new_player:${rel.new_player?.data?.id}`]?.attributes||{};
    if(pl.combo) continue;
    const line=parseFloat(a.line_score); if(!Number.isFinite(line)) continue;
    out.push({ name:pl.display_name||pl.name||"", match:pl.team&&a.description?`${pl.team} vs ${a.description}`:(a.description||pl.team||""),
      leagueRaw:inc[`league:${rel.league?.data?.id}`]?.attributes?.name||pl.league||"", stat:a.stat_type||a.stat_display_name||"",
      team:pl.team||"", opp:(a.description||"").replace(/\s+maps?\s*[\d\-+ ]+$/i,"").trim(),
      line, start:a.start_time||null, promo:!!a.is_promo, pid:p.id });
  }
  return out;
}
function parseUD(j){
  const byId=arr=>Object.fromEntries((arr||[]).map(x=>[x.id,x]));
  const players=byId(findArr(j,"players")), apps=byId(findArr(j,"appearances")), games=byId(findArr(j,"games")), solo=byId(findArr(j,"solo_games"));
  const out=[];
  for(const l of findArr(j,"over_under_lines")||[]){
    if(l.status&&l.status!=="active") continue;
    if(l.line_type&&/alt/i.test(l.line_type)) continue;
    const ou=l.over_under||{}, as=ou.appearance_stat||{};
    const ap=apps[as.appearance_id]||{}, pl=players[ap.player_id]||{};
    const g=(ap.match_type==="SoloGame"?solo:games)[ap.match_id]||{};
    const statName=as.display_stat||as.stat||"";
    let name=[pl.first_name,pl.last_name].filter(Boolean).join(" ").trim();
    if(!name&&ou.title){ name=ou.title.replace(/\s*O\/U\s*$/i,""); if(statName&&name.toLowerCase().endsWith(statName.toLowerCase())) name=name.slice(0,-statName.length); name=name.trim(); }
    if(!name) continue;
    const line=parseFloat(l.stat_value); if(!Number.isFinite(line)) continue;
    const live=o=>!o.status||/^(active|open)$/i.test(o.status);
    const hi=(l.options||[]).find(o=>o.choice==="higher"&&live(o)), lo=(l.options||[]).find(o=>o.choice==="lower"&&live(o));
    if(!hi&&!lo&&(l.options||[]).length) continue;
    out.push({ id:l.id, name, match:g.abbreviated_title||g.title||"", leagueRaw:pl.sport_id||g.sport_id||ou.sport_id||l.sport_id||state.udSport||"",
      stat:statName, line, start:g.scheduled_at||null, side:hi&&!lo?"over":lo&&!hi?"under":"both",
      overMult:hi?(parseFloat(hi.payout_multiplier)||1):null, underMult:lo?(parseFloat(lo.payout_multiplier)||1):null });
  }
  return out;
}

