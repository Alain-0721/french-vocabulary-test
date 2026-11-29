import React,{useEffect,useRef,useState} from 'react';
import {SPACE_NAMES,SPACE_TRANSITION_TIMING,liquidClipPath,liquidEdgeY,spacePalette,spaceTransitionTotal} from './space-transition.js';
import {stopSpaceTransitionAudio} from './space-transition-audio.js';
import './space-transition.css';

const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const smoothstep=value=>value*value*(3-2*value);
const droplets=Array.from({length:9},(_,index)=>({x:13+index*9.1+(index%3)*2.1,size:4+(index%4)*2,delay:(index%5)*82,distance:38+(index%4)*17}));
const bubbles=Array.from({length:12},(_,index)=>({x:5+(index*17.3)%91,size:4+(index%5)*2.4,delay:index*74,duration:650+(index%4)*170}));

export function LiquidSpaceTransition({transition,onSwitch,onComplete}){
 const root=useRef(null),fill=useRef(null),surface=useRef(null),raf=useRef(0),finished=useRef(false),switched=useRef(false);
 const api=useRef(()=>{});
 const switchRef=useRef(onSwitch),completeRef=useRef(onComplete);
 const [ready,setReady]=useState(false);
 switchRef.current=onSwitch;completeRef.current=onComplete;

 useEffect(()=>{
  const session=transition;
  if(!session)return;
  finished.current=false;switched.current=false;setReady(false);
  const target=spacePalette(session.to,session.theme),origin=spacePalette(session.from,session.theme);
  const rootNode=root.current,fillNode=fill.current,surfaceNode=surface.current;
  if(!rootNode||!fillNode||!surfaceNode)return;
  rootNode.style.setProperty('--liquid-bg',target.background);
  rootNode.style.setProperty('--liquid-panel',target.panel);
  rootNode.style.setProperty('--liquid-soft',target.soft);
  rootNode.style.setProperty('--liquid-accent',target.accent);
  rootNode.style.setProperty('--liquid-ink',target.ink);
  rootNode.style.setProperty('--liquid-muted',target.muted);
  rootNode.style.setProperty('--liquid-rgb',target.rgb);
  rootNode.style.setProperty('--liquid-origin',origin.accent);
  const width=()=>Math.max(1,window.visualViewport?.width||window.innerWidth);
  const height=()=>Math.max(1,window.visualViewport?.height||window.innerHeight);
  const supportsLiquidPath=globalThis.CSS?.supports?.('clip-path','path("M 0 0 L 1 0 L 1 1 L 0 1 Z")')===true;
  let started=0;
  const commit=()=>{
   if(switched.current)return;
   switched.current=true;
   switchRef.current?.(session.to);
  };
  const finish=()=>{
   if(finished.current)return;
   finished.current=true;cancelAnimationFrame(raf.current);stopSpaceTransitionAudio();
   commit();
   completeRef.current?.(session.id);
  };
  const draw=now=>{
   if(!started)started=now;
   const elapsed=now-started,w=width(),h=height(),rise=SPACE_TRANSITION_TIMING.rise,hold=SPACE_TRANSITION_TIMING.hold,settle=SPACE_TRANSITION_TIMING.settle;
   let coverage=0,opacity=1,phase='rise';
   if(elapsed<rise){coverage=smoothstep(elapsed/rise);opacity=Math.min(1,.24+smoothstep(elapsed/rise)*.86);}
   else if(elapsed<rise+hold){coverage=1;opacity=1;phase='cover';commit();}
   else if(elapsed<rise+hold+settle){const amount=(elapsed-rise-hold)/settle;coverage=1-smoothstep(amount);opacity=.92+(1-amount)*.08;phase='settle';commit();}
   else{finish();return;}
   const pulse=elapsed*.011;
   const top=Math.max(0,liquidEdgeY(h,coverage));
   if(supportsLiquidPath){
    const liquid=`path("${liquidClipPath(w,h,coverage,pulse)}")`;
    fillNode.style.clipPath=liquid;
    fillNode.style.webkitClipPath=liquid;
    fillNode.style.transform='translate3d(0,0,0)';
   }else{
    fillNode.style.clipPath='none';
    fillNode.style.webkitClipPath='none';
    fillNode.style.transform=`translate3d(0,${top.toFixed(2)}px,0)`;
   }
   fillNode.style.opacity=String(opacity);
   fillNode.style.setProperty('--liquid-rise',String(coverage));
   surfaceNode.style.top=`${top}px`;
   surfaceNode.style.opacity=String(coverage>0?Math.min(1,coverage*2.5):0);
   rootNode.dataset.phase=phase;
   raf.current=requestAnimationFrame(draw);
  };
  api.current=finish;
  const keydown=event=>{if(event.key==='Escape'){event.preventDefault();finish();}};
  document.addEventListener('keydown',keydown);
  const frame=requestAnimationFrame(()=>{setReady(true);raf.current=requestAnimationFrame(draw);});
  return()=>{cancelAnimationFrame(frame);cancelAnimationFrame(raf.current);document.removeEventListener('keydown',keydown);};
 },[transition?.id]);

 const skip=()=>api.current?.();
 if(!transition)return null;
 const label=SPACE_NAMES[transition.to]||transition.to;
 return <div ref={root} className={`gl-liquid-transition gl-liquid-${transition.to}`} data-phase="rise" data-theme={transition.theme} data-transition-id={transition.id}>
  <div ref={fill} className="gl-liquid-fill">
   <div className="gl-liquid-glow"/>
   <div className="gl-liquid-copy"><small>FRANLUMI · ESPACE</small><strong>{label}</strong><span>{{lookup:'正在打开词典',words:'词汇的光正在铺开',grammar:'规则的光正在铺开'}[transition.to]}</span></div>
   <div className="gl-liquid-bubbles" aria-hidden="true">{bubbles.map((bubble,index)=><i key={index} style={{'--x':bubble.x+'%','--size':bubble.size+'px','--delay':bubble.delay+'ms','--duration':bubble.duration+'ms'}}/>)}</div>
  </div>
  <div ref={surface} className="gl-liquid-surface" aria-hidden="true"/>
  <div className="gl-liquid-droplets" aria-hidden="true">{droplets.map((drop,index)=><i key={index} style={{'--x':drop.x+'%','--size':drop.size+'px','--delay':drop.delay+'ms','--distance':drop.distance+'px'}}/>)}</div>
  <button type="button" className={`gl-liquid-skip${ready?' ready':''}`} onClick={skip}>跳过切换</button>
  <span className="gl-space-transition-live" role="status" aria-live="polite">正在切换到{label}</span>
 </div>;
}
