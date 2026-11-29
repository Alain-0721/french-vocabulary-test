export const SPACE_AUDIO_STORAGE_KEY='franlumi:space-transition-audio:v1';
export const DEFAULT_SPACE_AUDIO=Object.freeze({enabled:false,volume:0.35});
export const SPACE_TRANSITION_TIMING=Object.freeze({rise:720,hold:90,settle:440,total:1250});
export const SPACE_NAMES=Object.freeze({lookup:'查找',words:'单词',grammar:'语法'});

const palettes={
 words:{
  light:{background:'#f7f8fc',panel:'#ffffff',soft:'#eef1ff',accent:'#5472db',ink:'#283344',muted:'#8a91a2',rgb:'84,114,219'},
  dark:{background:'#131d28',panel:'#1d2936',soft:'#25364b',accent:'#8da5f6',ink:'#d4deec',muted:'#a1b1c6',rgb:'141,165,246'}
 },
 grammar:{
  light:{background:'#fbf8f2',panel:'#fffefb',soft:'#f2eadb',accent:'#a57736',ink:'#343d37',muted:'#7c8277',rgb:'165,119,54'},
  dark:{background:'#20241f',panel:'#292e27',soft:'#373a2c',accent:'#d2ae70',ink:'#e1e5d9',muted:'#adb6a2',rgb:'210,174,112'}
 }
};

const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const smoothstep=value=>value*value*(3-2*value);

export function normalizeSpaceAudioSettings(raw){
 const source=raw&&typeof raw==='object'?raw:{};
 const volume=Number(source.volume);
 return {enabled:source.enabled===true,volume:Number.isFinite(volume)?clamp(volume,0,1):DEFAULT_SPACE_AUDIO.volume};
}

export function readSpaceAudioSettings(storage=globalThis.localStorage){
 try{return normalizeSpaceAudioSettings(JSON.parse(storage?.getItem(SPACE_AUDIO_STORAGE_KEY)||'null'));}catch{return {...DEFAULT_SPACE_AUDIO};}
}

export function saveSpaceAudioSettings(settings,storage=globalThis.localStorage){
 try{storage?.setItem(SPACE_AUDIO_STORAGE_KEY,JSON.stringify(normalizeSpaceAudioSettings(settings)));return true;}catch{return false;}
}

export function spacePalette(space,theme='light'){
 return (palettes[space]||palettes.words)[theme==='dark'?'dark':'light'];
}

export function spaceTransitionTotal(){
 return SPACE_TRANSITION_TIMING.rise+SPACE_TRANSITION_TIMING.hold+SPACE_TRANSITION_TIMING.settle;
}

export function liquidEdgeY(height,coverage){
 return height+62-(height+150)*smoothstep(clamp(coverage,0,1));
}

export function liquidClipPath(width,height,coverage,pulse=0){
 const w=Math.max(1,width),h=Math.max(1,height),c=clamp(coverage,0,1),top=liquidEdgeY(h,c);
 const amplitude=(3+19*Math.sin(Math.PI*c))*(0.86+0.14*Math.sin(pulse));
 const n=value=>Number(value.toFixed(2));
 const point=(x,y)=>`${n(x)} ${n(y)}`;
 return [
  `M 0 ${n(h)}`,
  `L 0 ${n(top+amplitude*.3)}`,
  `C ${point(w*.1,top-amplitude*.65)} ${point(w*.22,top+amplitude*.9)} ${point(w*.38,top-amplitude*.18)}`,
  `S ${point(w*.68,top+amplitude*1.22)} ${point(w*.82,top-amplitude*.46)}`,
  `S ${point(w*.94,top+amplitude*.38)} ${point(w,top-amplitude*.08)}`,
  `L ${n(w)} ${n(h)} Z`
 ].join(' ');
}
