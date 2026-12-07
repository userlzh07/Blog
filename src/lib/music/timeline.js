export function timelineWindow(total,start,span,full=false){
  const length=Number.isFinite(total)&&total>0?total:1
  const width=Number.isFinite(span)&&span>=.5?Math.min(span,length):Math.min(30,length)
  const a=full?0:Math.max(0,Math.min(Number.isFinite(start)?start:0,Math.max(0,length-width)))
  return {start:a,end:full?length:a+width}
}
export function windowContaining(time,total,span){
  const width=Math.max(.5,span||30)
  return timelineWindow(total,Math.floor(Math.max(0,time)/width)*width,width)
}
