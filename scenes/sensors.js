// micro:bit USB serial, 115200 baud, one JSON object per line.
window.DrivingSensors=(()=>{
 const state={brake:0,turn:0,live:false}
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
 let center=400,port,reader,watchdog,closing=false,last
 const box=document.createElement('div')
 box.style.cssText='position:fixed;right:1.5vw;top:12vh;z-index:99;background:#10253bea;color:white;border-radius:12px;padding:5px 8px;font:13px/1.5 system-ui;max-width:240px'
 box.innerHTML='<button type="button">連接 micro:bit</button><button type="button" hidden>校正中心</button><div role="status"></div><div></div>'
 const [connect,zero,status,values]=box.children
 for(const b of [connect,zero]){
  b.style.cssText='position:static;margin:2px;padding:5px 8px;color:white;background:#24536b;border:1px solid #69c7cf;border-radius:8px;font:inherit;cursor:pointer'
  b.onpointerdown=e=>e.preventDefault()
 }
 document.body.append(box)
 function update(brake,turn,live){
  const changed=state.brake!==brake||state.turn!==turn
  Object.assign(state,{brake,turn,live})
  if(changed)window.dispatchEvent(new Event('sensorinput'))
 }
 function reset(message){
  clearTimeout(watchdog);last=null;zero.hidden=true
  update(0,0,false);status.textContent=message;values.textContent=''
 }
 function sample({P3,P4}){
  if(![P3,P4].every(v=>Number.isInteger(v)&&v>=0&&v<=1023))return
  last={P3,P4}
  const pressure=Math.min(800,P3),offset=clamp(P4,20,800)-center
  // 近中心每 20 格 1 度，外段以連續斜率逐步加大，左右端點均為滿舵。
  const travel=Math.max(0,Math.abs(offset)-50)
  const span=offset<0?center-70:750-center
  const fine=Math.min(100,span/2)
  const outer=Math.max(0,travel-fine)/(span-fine)
  const degrees=travel/20+(80-span/20)*outer*outer
  const turn=Math.sign(offset)*degrees/80
  const brake=pressure<100?0:pressure<450?4.25:8.5
  update(brake,turn,true)
  zero.hidden=false;status.textContent=''
  values.textContent='P3 '+P3+' · '+(brake===0?'放開':brake===8.5?'重踩':'輕踩')+' ｜ P4 '+P4+' · '+Math.round(turn*80)+'°'
  clearTimeout(watchdog)
  watchdog=setTimeout(()=>reset('訊號中斷，已釋放控制'),800)
 }
 zero.onclick=()=>{
  if(!last)return
  if(last.P4<100||last.P4>720){status.textContent='請先將方向盤轉回中央';return}
  center=last.P4>=350&&last.P4<=450?400:last.P4;sample(last);zero.blur()
 }
 function stop(){
  closing=true;reset('');connect.disabled=true
  reader?.cancel().catch(()=>{})
 }
 connect.onclick=async()=>{
  connect.blur()
  if(port){stop();return}
  if(!navigator.serial){status.textContent='請使用電腦版 Chrome 或 Edge 開啟 HTTPS 網站';return}
  connect.disabled=true;closing=false
  let message='裝置已斷線，請重新連接'
  try{
   port=await navigator.serial.requestPort()
   await port.open({baudRate:115200})
   reader=port.readable.getReader()
   connect.disabled=false;connect.textContent='中斷連線'
   status.textContent='等待 P3、P4 資料…'
   const decoder=new TextDecoder()
   let buffer=''
   while(!closing){
    const {value,done}=await reader.read()
    if(done||closing)break
    const lines=(buffer+decoder.decode(value,{stream:true})).split('\n')
    buffer=lines.pop()
    if(buffer.length>256)buffer=''
    for(const line of lines){
     let item
     try{item=JSON.parse(line)}catch{continue}
     if(item)sample(item)
    }
   }
  }catch(e){
   message=e.name==='NotFoundError'?'':'無法讀取，請關閉其他序列埠工具後重連'
  }finally{
   reset(closing?'':message)
   reader?.releaseLock();reader=null
   if(port)await port.close().catch(()=>{})
   port=null;connect.disabled=false;connect.textContent='連接 micro:bit'
  }
 }
 addEventListener('pagehide',()=>{if(port)stop()})
 return state
})()
