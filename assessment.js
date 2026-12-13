// 本機專家系統 v1。只讀原始事件，分析分數與遊戲計分分開。
window.Assessment=(()=>{
 const games=[
  ['decision','路口決策',9],['reaction','危機瞬間',9],
  ['control','精準駕駛挑戰',6],['distance','距離與速度感知',9]
 ]
 const count=(a,f)=>a.filter(f).length
 const sum=(a,k)=>a.reduce((n,e)=>n+e[k],0)
 const clamp=x=>Math.min(1,Math.max(0,x))
 const natural=x=>Number.isInteger(x)&&x>=0
 const valid={
  decision:e=>typeof e.success==='boolean',
  reaction:e=>typeof e.hit==='boolean',
  control:e=>natural(e.collisions),
  distance:e=>natural(e.collisions)&&natural(e.short_gap_count)&&Number.isFinite(e.short_gap_s)&&e.short_gap_s>=0
 }
 function latest(list,profile,[key,,n]){
  return list.filter(r=>r.game===key&&r.participant_id===profile.participant_id&&
   r.phase===profile.phase&&r.difficulty===profile.difficulty&&r.run_status==='completed'&&
   r.schema_version===1&&r.events.length===n&&new Set(r.events.map(e=>e.event_id)).size===n&&
   r.events.every((e,i)=>e.event_id&&e.event_order===i+1&&e.event_status==='completed'&&valid[key](e)))
   .sort((a,b)=>b.ended_at.localeCompare(a.ended_at)||b.test_order-a.test_order)[0]
 }
 // 零階 Sugeno 模糊推論。低分程度、碰撞強度各有兩個互補隸屬度。
 function priority(score,hits){
  const low=clamp((100-score)/55),risk=clamp(hits/2)
  return (1-low)*(1-risk)*5+low*(1-risk)*75+(1-low)*risk*85+low*risk*100
 }
 function decision(es){
  const ok=count(es,e=>e.success),bad=es.filter(e=>!e.success)
  const hits=count(bad,e=>e.error_type?.includes('碰撞'))
  const tips=[
   [/行人/,'接近行穿線先鬆油門，確認行人已離開車輛行進路徑並有安全間隔，再向前行駛。'],
   [/紅燈/,'提早辨認號誌，在停止線前停穩。綠燈後仍要確認路口已淨空。'],
   [/幹線|支線/,'先找出幹支線標誌。從支線進入時先停穩，確認幹線車輛通過再起步。'],
   [/右方|同級/,'接近同級、同車道數的無號誌路口先減速，兩車都直行時留意右方來車。'],
   [/減速/,'在停止線前就開始減速，保留觀察左右來車的時間。'],
   [/對向/,'接近路口時以雙黃線為界，小幅修正方向，避免車身跨線。']
  ]
  const most=bad.map(e=>e.error_type).sort((a,b)=>count(bad,e=>e.error_type===b)-count(bad,e=>e.error_type===a))[0]
  return {score:100*ok/es.length,hits,facts:'安全通過 '+ok+' / 9 處。'+(most?'最常記錄的錯誤為「'+most+'」（'+count(bad,e=>e.error_type===most)+' 次）。':''),
   tip:tips.find(([re])=>re.test(most))?.[1]||(bad.length?'通過路口前放慢車速，確認橫向車輛已通過。':'維持先看號誌、再看行人與橫向車流的習慣。')}
 }
 function reaction(es,r){
  const hits=r.run_collisions??count(es,e=>e.hit)
  const valid=es.filter(e=>e.response_status==='valid'&&e.reaction_ms>0)
  const early=count(es,e=>e.response_status==='early'),miss=count(es,e=>e.response_status==='no_response')
  const avg=valid.length?Math.round(sum(valid,'reaction_ms')/valid.length):null
  const danger=es.find(e=>e.hit)?.event_type
  const advice={'前車急煞':'觀察前車煞車燈，平時先留足車距，亮燈後及早煞車。','行人突然衝出':'視線輪流掃過兩側路緣，注意行人開始向車道移動的瞬間。','路口車輛衝出':'接近路口時把視線移向支路出口，留意車頭開始移動。'}
  return {score:70*clamp(1-hits/9)+30*valid.length/9,hits,
   facts:'碰撞 '+hits+' 次，有效反應 '+valid.length+' / 9 次'+(avg===null?'，無有效平均時間':'，平均 '+avg+' ms')+'。提前 '+early+' 次，未反應 '+miss+' 次。',
   tip:advice[danger]||(miss?'看見危機時立即煞車，先練習辨識危機出現的時點。':early?'部分事件開始前已按住煞車。回看是否有持續按鍵，勿為了計時延後必要煞車。':valid.length<9?'部分反應無法計時，建議在不中斷的環境重測。':'維持觀察前車與路側的節奏，避免只盯著單一位置。')}
 }
 function control(es){
  const hits=sum(es,'collisions'),clean=count(es,e=>!e.collisions)
  const signals=es.flatMap(e=>e.event_type==='變換車道超車'?[e.left_signal,e.right_signal]:[e.left_signal]).filter(v=>typeof v==='boolean')
  const used=count(signals,Boolean),dist=es.map(e=>e.min_clearance_m).filter(Number.isFinite)
  const risk=es.find(e=>e.collisions)?.event_type
  return {score:signals.length?70*clean/6+30*used/signals.length:100*clean/6,hits,
   facts:'無碰撞完成 '+clean+' / 6 項，碰撞 '+hits+' 次。正確打燈 '+used+' / '+signals.length+' 次。'+(dist.length?'最近車身間距 '+Math.min(...dist).toFixed(2)+' m。':''),
   tip:risk?(risk==='變換車道超車'?'超車前確認左後方空檔，切回前確認已完全超過目標車並拉開距離。':risk+'曾碰撞。轉向前先減速，確認對向與側方車流都有空檔再轉。'):used<signals.length?'先打方向燈再轉向，超車切回右側前記得切換右方向燈。':'維持打燈和確認側後方空檔的順序，再練習平順修正車頭。'}
 }
 function distance(es){
  const hits=sum(es,'collisions'),times=sum(es,'short_gap_count'),secs=sum(es,'short_gap_s')
  const safe=count(es,e=>e.short_gap_count===0&&e.short_gap_s===0),clean=count(es,e=>!e.collisions)
  const worst=es.slice().sort((a,b)=>b.short_gap_s-a.short_gap_s)[0]
  return {score:60*safe/9+40*clean/9,hits,
   facts:'車距過短 '+times+' 次，共 '+secs.toFixed(2)+' 秒。碰撞 '+hits+' 次。'+(secs?'過近最久的情境是「'+worst.event_type+'」。':''),
   tip:hits?'前車煞車燈一亮就準備減速，避免等到車距明顯縮短才踩煞車。':secs?'車速提高時主動拉長間隔。即使後車鳴笛，也要先確認前方有足夠空間。':'持續依車速調整距離，前車放慢時提早鬆油門，保留煞停空間。'}
 }
 function read(profile=DrivingRecords.profile()){
  const runs=DrivingRecords.runs()
  const selected=games.map(g=>latest(runs,profile,g))
  const done=selected.filter(Boolean).length
  const cards=done!==4?[]:selected.map((r,i)=>{
   const [key,title]=games[i],item=({decision,reaction,control,distance})[key](r.events,r)
   const score=Math.round(item.score)
   return {...item,key,title,score,priority:priority(score,item.hits),order:r.test_order,date:r.ended_at}
  })
  return {profile,selected,done,cards}
 }
 function label(p){
  return '編號末六碼 '+p.participant_id.slice(-6)+' · '+({pre:'前測',training:'訓練',post:'後測'}[p.phase]||'階段未設定')+' · '+({easy:'簡單',medium:'中等',hard:'困難'}[p.difficulty]||'難度未設定')
 }
 function watch(render){
  addEventListener('pageshow',render)
  addEventListener('storage',e=>{if(!e.key||e.key.startsWith('safe-driving.v1.'))render()})
 }
 // 後測只取同一人、同一難度的完整前測，不以訓練或後測補缺。
 function pretestBaseline(){
  const {profile,selected,cards,done}=read({...DrivingRecords.profile(),phase:'pre'})
  if(done!==4)return null
  const abilities=cards.map(({key,score,priority},i)=>({
   game:key,score,priority,run_id:selected[i].run_id,ended_at:selected[i].ended_at
  })).sort((a,b)=>b.priority-a.priority)
  return {...profile,assessment_version:1,abilities}
 }
 return {games,read,label,watch,pretestBaseline}
})()
