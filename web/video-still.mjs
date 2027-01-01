// W117: a still picture as a short video, made on this device. The editor then
// treats it like any other clip: preview, tools, saving and storage need no
// second way. Used for photos as clips and for a frozen picture.
import {encodeAgain132,encodeOffline52,encodeSound144,loudness92,supportedEncoder52,supportedAudioEncoder53} from './video-offline-export.mjs';
const even=n=>Math.max(2,Math.round(n/2)*2);
// The largest size up to an edge and to 4K in pixels, in the shape of the picture.
export function stillSize117(width,height,edge=3840){
  if(![width,height].every(n=>Number.isFinite(n)&&n>=1))throw new Error('Invalid picture size.');
  if(Math.max(width,height)/Math.min(width,height)>8)throw new Error('This picture is too long and narrow for a video.');
  const k=Math.min(1,edge/Math.max(width,height),Math.sqrt(3840*2160/(width*height)));
  // Encoders need some width; a very small picture is enlarged.
  const up=Math.max(k,160/Math.min(width,height));let w=even(width*up),h=even(height*up);
  while(w*h>3840*2160){w-=2;h=even(w*height/width);}
  return {width:w,height:h};
}
export function stillPlan117(size,seconds){
  if(!(seconds>=1&&seconds<=30))throw new Error('Invalid length for a still picture.');
  const area=size.width*size.height,clip={id:'still',start:0,end:seconds};
  return {width:size.width,height:size.height,fps:30,duration:seconds,videoBitrate:Math.round(Math.max(4e6,Math.min(36e6,area*9))),audioBitrate:128000,offline52:true,
    segments:[{clip,speed:1,projectStart:0,projectEnd:seconds}]};
}
const thumb=(source,area)=>{const g=area.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0,32,32);return g.getImageData(0,0,32,32).data;};
// How far the made video is from the picture, 0 to 255 per colour on average.
export function difference117(a,b){let sum=0;for(let i=0;i<a.length;i+=4)sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);return sum/(a.length/4*3);}
// picture: anything a canvas can draw, already the right way up.
export async function makeStill117(picture,width,height,{seconds=10,edge=3840,signal,onProgress=()=>{},decoded}={}){
  const check=()=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');};let last=null;
  for(const limit of [edge,1920,1280].filter((e,i,a)=>e<=edge&&a.indexOf(e)===i)){
    const size=stillSize117(width,height,limit),plan=stillPlan117(size,seconds);
    for(const format of ['mp4','webm']){
      check();if(!await supportedEncoder52(plan,format,'no-preference')||!await supportedAudioEncoder53(plan,format))continue;
      const canvas=document.createElement('canvas'),small=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;small.width=small.height=32;
      try{
        const g=canvas.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,size.width,size.height);g.imageSmoothingQuality='high';g.drawImage(picture,0,0,size.width,size.height);
        const wanted=thumb(canvas,small),samples=seconds*48000;
        const audio=await encodeSound144(plan,{sampleRate:48000,numberOfChannels:2,length:samples,read:async(at,n)=>[new Float32Array(n),new Float32Array(n)]},{format,signal,meter:loudness92()});
        const r=await encodeAgain132(()=>encodeOffline52(plan,{format,hardware:'no-preference',signal,audio,onProgress,draw:async()=>canvas}),{signal});check();
        // Never add a black or wrong picture.
        const difference=await decoded(r.blob,video=>difference117(wanted,thumb(video,small)));check();
        if(!(difference<=8))throw new Error('The picture came out different.');
        return {blob:r.blob,format,...size,seconds,difference};
      }catch(error){check();last=error;}
      finally{canvas.width=canvas.height=small.width=small.height=1;}
    }
  }
  throw last??new Error('This browser cannot make a video from a picture. Try a current Safari, Chrome or Edge.');
}
