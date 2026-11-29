let activeGraph=null;
let closeTimer=0;

function stopSources(graph){
 if(!graph)return;
 const now=graph.context.currentTime;
 try{
  graph.master.gain.cancelScheduledValues(now);
  graph.master.gain.setTargetAtTime(0.0001,now,0.025);
 }catch{}
 for(const source of graph.sources)try{source.stop(now+0.04);}catch{}
}

export function stopSpaceTransitionAudio(){
 if(!activeGraph)return;
 const graph=activeGraph;
 stopSources(graph);
 activeGraph=null;
 clearTimeout(closeTimer);
 closeTimer=setTimeout(()=>{
  closeTimer=0;
  try{if(graph.context.state!=='closed')graph.context.close?.();}catch{}
 },70);
}

export function playSpaceTransitionAudio(volume=0.35,to='grammar'){
 if(typeof window==='undefined'||volume<=0)return false;
 const AudioConstructor=window.AudioContext||window.webkitAudioContext;
 if(!AudioConstructor)return false;
 let context=null;
 try{
  stopSpaceTransitionAudio();
  context=new AudioConstructor();
  const master=context.createGain(),now=context.currentTime+0.015,sources=[];
  activeGraph={context,master,sources};
  context.resume?.().catch?.(()=>{});
  master.gain.setValueAtTime(0.0001,now);
  master.gain.exponentialRampToValueAtTime(Math.max(0.0001,volume*.22),now+.06);
  master.gain.exponentialRampToValueAtTime(Math.max(0.0001,volume*.1),now+.64);
  master.gain.exponentialRampToValueAtTime(0.0001,now+1.08);
  master.connect(context.destination);
  const oscillator=context.createOscillator(),oscGain=context.createGain(),filter=context.createBiquadFilter();
  oscillator.type='sine';
  oscillator.frequency.setValueAtTime(to==='grammar'?205:245,now);
  oscillator.frequency.exponentialRampToValueAtTime(to==='grammar'?430:360,now+.72);
  oscGain.gain.setValueAtTime(0.0001,now);
  oscGain.gain.exponentialRampToValueAtTime(0.12,now+.18);
  oscGain.gain.exponentialRampToValueAtTime(0.0001,now+.94);
  filter.type='lowpass';
  filter.frequency.setValueAtTime(900,now);
  filter.frequency.exponentialRampToValueAtTime(260,now+.92);
  oscillator.connect(oscGain).connect(filter).connect(master);
  oscillator.start(now);oscillator.stop(now+1.02);
  sources.push(oscillator);
  const length=Math.max(1,Math.floor(context.sampleRate*.82));
  const noiseBuffer=context.createBuffer(1,length,context.sampleRate),channel=noiseBuffer.getChannelData(0);
  let seed=to==='grammar'?73:31;
  for(let index=0;index<length;index++){
   seed=(seed*16807)%2147483647;
   const envelope=Math.sin(Math.PI*index/length);
   channel[index]=((seed/2147483647)*2-1)*envelope;
  }
  const noise=context.createBufferSource(),band=context.createBiquadFilter(),noiseGain=context.createGain();
  noise.buffer=noiseBuffer;
  band.type='bandpass';
  band.frequency.setValueAtTime(to==='grammar'?520:720,now);
  band.frequency.exponentialRampToValueAtTime(to==='grammar'?1180:960,now+.72);
  band.Q.setValueAtTime(.7,now);
  noiseGain.gain.setValueAtTime(0.035,now);
  noise.connect(band).connect(noiseGain).connect(master);
  noise.start(now);noise.stop(now+.86);
  sources.push(noise);
  [.22,.41,.61].forEach((delay,index)=>{
   const bubble=context.createOscillator(),gain=context.createGain(),start=now+delay;
   bubble.type='sine';
   bubble.frequency.setValueAtTime(to==='grammar'?510+index*125:590+index*105,start);
   bubble.frequency.exponentialRampToValueAtTime(to==='grammar'?790+index*150:830+index*100,start+.09);
   gain.gain.setValueAtTime(.0001,start);
   gain.gain.exponentialRampToValueAtTime(.028+index*.006,start+.025);
   gain.gain.exponentialRampToValueAtTime(.0001,start+.16);
   bubble.connect(gain).connect(master);
   bubble.start(start);bubble.stop(start+.18);
   sources.push(bubble);
  });
  context.addEventListener?.('statechange',()=>{if(context.state==='closed'&&activeGraph?.context===context)activeGraph=null;},{once:true});
  return true;
 }catch{
  if(activeGraph?.context===context)stopSpaceTransitionAudio();
  else try{context?.close?.();}catch{}
  return false;
 }
}
