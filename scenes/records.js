// Safe-driving v1. One storage key per run. No network requests or raw key logs.
window.DrivingRecords=(()=>{
 const prefix='safe-driving.v1.', memory=new Map()
 let failed=false
 function warning(){
  if(failed)return
  failed=true
  const el=document.createElement('div')
  el.setAttribute('role','alert')
  el.style.cssText='position:fixed;bottom:0;left:0;background:#671e26;color:white;padding:5px;z-index:9999'
  el.textContent='無法存取本機紀錄，請在離開前下載本次明細。'
  document.body.append(el)
 }
 function read(key){
  try{return JSON.parse(localStorage.getItem(prefix+key))??(failed?memory.get(key):null)}
  catch{warning();return memory.get(key)}
 }
 function write(key,value){
  memory.set(key,value)
  try{localStorage.setItem(prefix+key,JSON.stringify(value))}
  catch{warning()}
 }
 const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
 const now=()=>new Date().toISOString()
 function profile(){
  let data=read('profile')
  if(!data){
   data={participant_id:'P-'+uid(),phase:"pre",difficulty:null}
   write('profile',data)
  }
  if(!data.phase){data.phase="pre";write("profile",data)}
  return data
 }
 function configure({phase,difficulty},fresh=false){
  const data={...profile(),phase:phase||"pre",difficulty:difficulty||null}
  if(fresh)data.participant_id='P-'+uid()
  write('profile',data)
  return data
 }
 function select(id){
  if(!runs().some(r=>r.participant_id===id))return
  write('profile',{participant_id:id,phase:"pre",difficulty:null})
 }
 function erase(list,participant=null){
  const remove=key=>{
   localStorage.removeItem(prefix+key)
   memory.delete(key)
  }
  for(const r of list)remove('run.'+r.run_id)
  if(participant){
   remove('sequence.'+participant)
   if(profile().participant_id===participant)configure({},true)
  }
 }
 function runs(){
  const ids=new Set(memory.keys())
  try{for(const key of Object.keys(localStorage))if(key.startsWith(prefix+'run.'))ids.add(key.slice(prefix.length))}
  catch{warning()}
  return [...ids].filter(k=>k.startsWith('run.')).map(k=>failed&&memory.has(k)?memory.get(k):read(k))
   .filter(r=>r&&Array.isArray(r.events)).sort((a,b)=>a.started_at.localeCompare(b.started_at))
 }
 const fields=('schema_version participant_id phase difficulty game test_order run_id run_status started_at ended_at planned_events input_device event_id event_order event_type event_status event_started_at event_ended_at response_status response_key reaction_ms success error_type run_collisions run_short_gap_count run_short_gap_s collisions').split(' ')
 const metrics=('topic side signalized stopped slowed stop_required crossing_kmh crossing_light elapsed_s pre_brake timing_interrupted hit left_signal left_delay_s left_action right_signal right_delay_s right_action min_clearance_m red_stop short_gap_count short_gap_s outcome').split(' ')
 function flat(list){
  return list.flatMap(({events,...run})=>(events.length?events:[{}]).map(event=>({...run,...event})))
 }
 function csv(list){
  const cols=[...fields,...metrics]
  function quote(v){
   let s=v==null?'':String(v)
   if(typeof v==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s
   return '"'+s.replaceAll('"','""')+'"'
  }
  return [cols,...flat(list).map(r=>cols.map(k=>r[k]))].map(row=>row.map(quote).join(',')).join('\r\n')
 }
 function download(list,name='Safe-driving'){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv(list)],{type:'text/csv;charset=utf-8'}))
  a.download=name+'-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 function create(game,planned_events){
  const initial=profile()
  function guard(){
   const p=profile()
   if((run&&persisted&&!failed&&!read('run.'+run.run_id))||p.participant_id!==initial.participant_id||p.phase!==initial.phase||p.difficulty!==initial.difficulty||
      (run?.run_status!=='completed'&&Assessment.read().selected.some(r=>r?.game===game))){
    location.replace('../')
   }
  }
  addEventListener('pageshow',e=>{if(e.persisted)location.replace('../');else guard()})
  addEventListener('storage',e=>{if(e.key?.startsWith(prefix))guard()})
  let run,current,persisted=false,clock=null,extras=null,device=null
  guard()
  const held=new Set()
  function save(){
   if(!run)return
   const key='run.'+run.run_id
   // 管理頁已刪除的場次不可在離開遊戲時重新寫入。
   if(persisted&&!failed&&!read(key))return
   write(key,run)
   persisted=true
  }
  function start(){
   if(run)return
   const person=initial,key='sequence.'+person.participant_id
   const test_order=(read(key)||0)+1
   write(key,test_order)
   run={schema_version:1,...person,game,test_order,run_id:uid(),run_status:'in_progress',
    planned_events,input_device:device,started_at:now(),events:[]}
   save()
  }
  function begin(event_type,values={},snapshot=null){
   start()
   const event_order=run.events.length+1
   current={event_id:run.run_id+'-'+event_order,event_order,event_type,event_status:'in_progress',
    event_started_at:now(),response_status:'not_measured',reaction_ms:null,...values}
   run.events.push(current);clock=null;extras=snapshot;save()
   return current
  }
  function sensorHeld(key){
   const s=window.DrivingSensors
   return key==='ArrowDown'?s?.brake>0:game!=='reaction'&&key==='ArrowLeft'?s?.turn<0:false
  }
  function cue(key){
   if(!current||current.response_key)return
   current.response_key=key
   current.response_status=held.has(key)||sensorHeld(key)?'early':'pending'
   clock=performance.now();save()
  }
  function pause(){
   held.clear()
   if(current?.response_key&&current.response_status==='pending'){
    current.response_status='interrupted';clock=null;save()
   }
  }
  function markDevice(source){
   device=!device||device===source?source:'mixed'
   if(run&&run.input_device!==device){run.input_device=device;save()}
  }
  function listen(win){
   const sensorInput=()=>{
    const s=window.DrivingSensors
    if(!s||win.document.querySelector('dialog')?.open)return
    if(s.brake||(game!=='reaction'&&s.turn))markDevice('sensor')
    if(current&&sensorHeld(current.response_key))respond(current.response_key)
   }
   window.addEventListener('sensorinput',sensorInput)
   sensorInput()
   const input=e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyX','KeyZ'].includes(e.code))return
    if(e.type==='keyup'){held.delete(e.code);return}
    if(e.repeat||win.document.querySelector('dialog')?.open)return
    held.add(e.code)
    if(e.isTrusted)markDevice('keyboard')
    respond(e.code)
   }
   function respond(code){
    if(clock!==null&&current?.response_status==='pending'&&current.response_key===code){
     const delta=performance.now()-clock
     current.response_status=delta>0?'valid':'unresolved'
     current.reaction_ms=delta>0?delta:null
     clock=null;save()
    }
   }
   for(const w of [window,win]){
    for(const type of ['keydown','keyup'])w.addEventListener(type,input,true)
    w.addEventListener('keydown',e=>{if(e.code==='KeyP'&&!e.repeat)pause()},true)
   }
   win.addEventListener('blur',pause)
   window.addEventListener('blur',()=>{if(document.activeElement!==win.frameElement)pause()})
   document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  }
  function closeWindow(){
   if(current?.response_status==='pending')current.response_status='no_response'
   clock=null
  }
  function end(values={}){
   if(!current)return
   Object.assign(current,extras?.(),values,{event_status:'completed',event_ended_at:now()})
   if(current.response_status==='pending')current.response_status='no_response'
   if(current.response_status!=='valid')current.reaction_ms=null
   clock=extras=current=null;save()
  }
  function finish(parent){
   run.run_status='completed';run.ended_at=now();save()
   const btn=document.createElement('button')
   btn.type='button';btn.textContent='下載事件明細 CSV';btn.style.margin='4px'
   btn.onclick=()=>download([run],game)
   const home=document.createElement('button')
   home.type='button';home.textContent='回首頁看判定進度';home.style.margin='4px'
   home.onclick=()=>location.assign('../')
   for(const retry of parent.querySelectorAll('#retry,button[onclick="location.reload()"]'))retry.style.display='none'
   parent.append(btn,home)
   home.focus()
  }
  // 離開頁面前同步寫入。瀏覽器若強制終止，保留最近一次 in_progress 快照。
  addEventListener('pagehide',()=>{
   if(run?.run_status!=='in_progress')return
   run.run_status='interrupted';run.ended_at=now()
   if(current)Object.assign(current,extras?.(),{event_status:'interrupted',event_ended_at:run.ended_at,
    response_status:'interrupted',reaction_ms:null,success:null,error_type:'interrupted'})
   save()
  })
  addEventListener('pageshow',e=>{if(e.persisted&&run?.run_status==='interrupted')location.reload()})
  return {closeWindow,totals(values){Object.assign(run,values)},listen,start,begin,cue,end,finish,save,get current(){return current}}
 }
 return {create,profile,configure,select,runs,erase,download,csv}
})()
