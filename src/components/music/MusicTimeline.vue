<script setup>
import {computed,onMounted,onUnmounted,ref,watch} from 'vue'
import {noteName} from '../../lib/music/dsp.js'
const props=defineProps({notes:Array,chords:Array,analysis:Object,waveform:Array,trackDuration:Number,start:Number,end:Number,now:Number,bpm:Number,mode:String,selectedId:String})
const emit=defineEmits(['seek','select'])
const visibleChords=computed(()=>(props.chords||[]).filter(c=>c.end>start()&&c.start<end()).map(c=>({...c,left:100*(Math.max(start(),c.start)-start())/(end()-start()),width:100*(Math.min(end(),c.end)-Math.max(start(),c.start))/(end()-start())})))
// Audio playback positions can be rounded by the browser at segment boundaries.
const chordActive=c=>props.now+.002>=c.start&&props.now+.002<c.end
const currentChord=computed(()=>(props.chords||[]).find(chordActive))
const chordTime=value=>Number(value).toFixed(1)
const chordHint=c=>`${c.label} · ${chordTime(c.start)}–${chordTime(c.end)} 秒 · ${c.manual?'手动修订':'和弦候选，模板相似度 '+Math.round((c.score||0)*100)+'%'}；点击定位`

const canvas=ref(null)
let cached,observer,drawFrame,low=48,high=84
const start=()=>Number.isFinite(props.start)?props.start:0,end=()=>Math.max(start()+.5,props.end||1)
function redraw(){
  if(!canvas.value)return
  const width=Math.max(320,canvas.value.clientWidth),height=370,dpr=Math.min(window.devicePixelRatio||1,2)
  canvas.value.width=Math.round(width*dpr);canvas.value.height=height*dpr
  cached=document.createElement('canvas');cached.width=canvas.value.width;cached.height=canvas.value.height
  const ctx=cached.getContext('2d');ctx.scale(dpr,dpr);ctx.fillStyle='#111c2a';ctx.fillRect(0,0,width,height)
  const left=52,right=width-14,span=end()-start(),x=t=>left+(t-start())/span*(right-left),plotTop=85,plotBottom=328
  const pitches=[...(props.notes||[]).filter(n=>n.end>=start()&&n.start<=end()).map(n=>n.midi),...(props.analysis?.frames||[]).filter(f=>f.time>=start()&&f.time<=end()&&f.midi!==null&&f.confidence>(props.analysis?.pitchThreshold??.78)).map(f=>f.midi)]
  low=pitches.length?Math.max(0,Math.floor(Math.min(...pitches))-3):48;high=pitches.length?Math.min(127,Math.ceil(Math.max(...pitches))+3):84
  if(high-low<12){const middle=(high+low)/2;low=Math.max(0,Math.floor(middle-6));high=Math.min(127,low+12)}
  const y=midi=>plotBottom-(midi-low)/(high-low)*(plotBottom-plotTop)
  ctx.font='10px system-ui';ctx.fillStyle='#8392aa';ctx.fillText('全曲波形',6,20)
  const waveform=props.waveform||[]
  ctx.strokeStyle='#8f9dbb';ctx.lineWidth=1;ctx.beginPath()
  for(let pixel=0;pixel<right-left;pixel++){
    const t=pixel/(right-left)*Math.max(.1,props.trackDuration||end()),index=Math.floor(t/Math.max(.1,props.trackDuration||end())*waveform.length),pair=waveform[index]
    if(pair){ctx.moveTo(left+pixel,44-pair[1]*25);ctx.lineTo(left+pixel,44-pair[0]*25)}
  }
  ctx.stroke()
  const whole=Math.max(.1,props.trackDuration||end()),ox=t=>left+t/whole*(right-left)
  if(props.analysis){ctx.fillStyle='#69c9ad33';ctx.fillRect(ox(props.analysis.offset),22,(props.analysis.duration/whole)*(right-left),42)}
  ctx.strokeStyle='#d2e7ee';ctx.strokeRect(ox(start()),22,Math.max(2,(end()-start())/whole*(right-left)),42)
  ctx.fillStyle='#8bafbd';ctx.fillText('0s',left,77);ctx.fillText(whole.toFixed(1)+'s',right-45,77)
  if(props.mode==='spectrum'&&props.analysis?.spectra?.length){
    const spectra=props.analysis.spectra,binCount=spectra[0].bins.length,minimum=props.analysis.spectralMinHz??55
    for(let i=0;i<spectra.length;i++){
      const column=spectra[i],next=spectra[i+1]?.time??column.time+.5;if(next<start()||column.time>end())continue;const a=x(Math.max(start(),column.time)),b=x(Math.min(end(),next))
      column.bins.forEach((db,k)=>{const v=Math.max(0,Math.min(1,(db+85)/70));ctx.fillStyle=`hsl(${230-v*60} 65% ${8+v*60}%)`;const yy=plotBottom-(k+1)/binCount*(plotBottom-plotTop);ctx.fillRect(a,yy,Math.max(1,b-a+1),(plotBottom-plotTop)/binCount+1)})
    }
    ctx.fillStyle='#aebbd0';for(const f of [27.5,110,440,1760]){const at=Math.log2(f/minimum)*24;if(at>=0&&at<binCount)ctx.fillText(f+' Hz',2,plotBottom-at/binCount*(plotBottom-plotTop))}
  }else{
    for(let midi=low;midi<=high;midi++){
      const yy=y(midi),pc=(midi%12+12)%12
      ctx.fillStyle=[1,3,6,8,10].includes(pc)?'#ffffff03':'#ffffff07';ctx.fillRect(left,yy-(plotBottom-plotTop)/(high-low)/2,right-left,(plotBottom-plotTop)/(high-low))
      if(pc===0){ctx.fillStyle='#8796ac';ctx.fillText(noteName(midi),8,yy+3);ctx.strokeStyle='#ffffff12';ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke()}
    }
  }
  const step=Number.isFinite(props.bpm)&&props.bpm>=20?60/props.bpm:1,multiple=Math.max(1,Math.ceil(span/step/36))
  for(let time=start();time<=end();time+=step*multiple){ctx.strokeStyle='#ffffff13';ctx.beginPath();ctx.moveTo(x(time),78);ctx.lineTo(x(time),plotBottom);ctx.stroke();ctx.fillStyle='#8190a6';ctx.fillText(time.toFixed(1)+'s',x(time)+3,350)}
  if(props.analysis){const a=Math.max(start(),props.analysis.offset),b=Math.min(end(),props.analysis.offset+props.analysis.duration);ctx.fillStyle='#030a13aa';if(a>=b){ctx.fillRect(left,plotTop,right-left,plotBottom-plotTop);ctx.fillStyle='#849bad';ctx.fillText('此处尚未分析',left+15,plotTop+20)}else{if(a>start())ctx.fillRect(left,plotTop,x(a)-left,plotBottom-plotTop);if(b<end())ctx.fillRect(x(b),plotTop,right-x(b),plotBottom-plotTop)}}
  if(props.mode!=='spectrum'){
    const heightNote=Math.max(4,(plotBottom-plotTop)/(high-low)*.78)
    for(const note of props.notes||[]){
      const a=x(note.start),b=x(note.end),yy=y(note.midi)
      if(b<left||a>right)continue
      ctx.fillStyle=`rgba(133,211,190,${.3+.55*(note.confidence??1)})`;ctx.fillRect(Math.max(left,a),yy-heightNote/2,Math.max(2,Math.min(right,b)-Math.max(left,a)),heightNote)
      if(note.id===props.selectedId){ctx.strokeStyle='#f4c981';ctx.strokeRect(a-1,yy-heightNote/2-2,Math.max(3,b-a+2),heightNote+4)}
    }
    ctx.strokeStyle='#f4d099';ctx.lineWidth=1.2;ctx.beginPath();let pen=false
    for(const f of props.analysis?.frames||[]){if(f.midi===null||f.confidence<(props.analysis?.pitchThreshold??.78)){pen=false;continue}const xx=x(f.time),yy=y(f.midi);if(xx<left||xx>right)continue;pen?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);pen=true}ctx.stroke()
  }
  ctx.fillStyle='#8d9cb3';ctx.fillText(props.mode==='spectrum'?'对数频率频谱 · 27.5 Hz–5.6 kHz':'绿色：可编辑音符 · 金色：基频轨迹',left,366)
  cursor()
}
function cursor(){
  cancelAnimationFrame(drawFrame)
  drawFrame=requestAnimationFrame(()=>{
    if(!canvas.value||!cached)return
    const ctx=canvas.value.getContext('2d'),dpr=Math.min(window.devicePixelRatio||1,2),width=canvas.value.width/dpr
    ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(cached,0,0);ctx.setTransform(dpr,0,0,dpr,0,0)
    if(props.now>=start()&&props.now<=end()){const x=52+(props.now-start())/(end()-start())*(width-66);ctx.strokeStyle='#edf2ff';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,4);ctx.lineTo(x,331);ctx.stroke()}
  })
}
function clicked(event){
  const box=canvas.value.getBoundingClientRect(),xx=event.clientX-box.left,yy=event.clientY-box.top,fraction=Math.max(0,Math.min(1,(xx-52)/(box.width-66))),time=yy<78?fraction*(props.trackDuration||end()):start()+fraction*(end()-start())
  emit('seek',time)
  if(yy>=85&&props.mode!=='spectrum'){const midi=low+(328-yy)/(328-85)*(high-low),note=props.notes?.find(n=>time>=n.start&&time<=n.end&&Math.abs(n.midi-midi)<1.1);if(note)emit('select',note.id)}
}
onMounted(()=>{observer=new ResizeObserver(redraw);observer.observe(canvas.value);redraw()})
watch(()=>[props.analysis,props.waveform,props.trackDuration,props.start,props.end,props.bpm,props.mode,props.selectedId],redraw)
watch(()=>props.notes,redraw,{deep:true})
watch(()=>props.now,cursor)
onUnmounted(()=>{observer?.disconnect();cancelAnimationFrame(drawFrame)})
</script>
<template>
  <div class="music-timeline-wrap">
    <div class="chord-heading"><strong>和弦候选 · {{ currentChord?.label || '—' }}</strong><span>{{ currentChord ? chordTime(currentChord.start)+'–'+chordTime(currentChord.end)+' 秒' : '播放或定位后显示当前和弦' }}</span></div>
    <div class="chord-ruler" aria-label="与音高图对齐的和弦候选时间轴">
      <div class="chord-track">
        <button v-for="(chord,i) in visibleChords" :key="i" class="chord-block" :class="{active:chordActive(chord),manual:chord.manual}" :style="{left:chord.left+'%',width:chord.width+'%'}" :title="chordHint(chord)" :aria-label="chordHint(chord)" @click="emit('seek',chord.start)">{{ chord.label }}</button>
        <span v-if="!visibleChords.length" class="chord-empty">此范围尚无和弦候选，请先运行基础分析。</span>
        <i v-if="now>=start()&&now<=end()" class="chord-cursor" :style="{left:100*(now-start())/(end()-start())+'%'}"></i>
      </div>
    </div>
    <p class="chord-help">和弦条与下方音高图共用时间范围；可点击定位、悬停查看名称和时间。全曲标签拥挤时切换 10 / 30 秒视图。和弦候选表示整体和声，不代表已分离出吉他或钢琴的各个音。</p>
    <canvas ref="canvas" class="music-timeline" role="img" aria-label="音高钢琴卷帘或频谱图。上方独立色条显示和弦候选；点击图可定位到音频时间，点击音符可选中编辑。" @click="clicked"></canvas>
  </div>
</template>
<style scoped>
.chord-heading{display:flex;align-items:center;flex-wrap:wrap;gap:12px;color:#e1c895;font-size:13px;margin:12px 0 8px}.chord-heading span{font-size:12px;color:#95a7b9}.chord-ruler{padding:0 14px 0 52px;background:#111c2a;border:1px solid #ffffff15;border-radius:8px}.chord-track{height:38px;position:relative;overflow:hidden}.chord-block{position:absolute;top:4px;height:30px;min-width:0;padding:2px 4px;border:1px solid #d9bb6b66;border-radius:3px;background:#66532c;color:#ffebbb;text-align:left;font:11px system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;box-sizing:border-box}.chord-block:hover,.chord-block:focus-visible,.chord-block.active{background:#a18540;color:#fff7dc;z-index:1}.chord-block.manual{border-color:#78d7b9}.chord-cursor{position:absolute;top:0;height:38px;width:1px;background:#fff;pointer-events:none;z-index:2}.chord-empty{font-size:12px;color:#91a3b6;line-height:38px}.chord-help{font-size:11px;line-height:1.7;color:#95a7b9;margin:7px 0 10px}
</style>
