import { createPennysworthRenderer, pennysworthMoments, type Scene } from '../../../assets/moments/renderer.mjs'
import coin from '../../../assets/moments/gold-coin.png'
import coins from '../../../assets/moments/coin-pile.png'
import bill from '../../../assets/moments/dollar-bill.png'
import bills from '../../../assets/moments/bill-pile.png'

export async function renderMoment(canvas:HTMLCanvasElement,id:Scene,landed:boolean,finish:()=>void,signal:AbortSignal,payment?:string) {
  const scene=pennysworthMoments[id]
  const renderer=await createPennysworthRenderer(canvas,{coin,coins,bill,bills},payment)
  if(signal.aborted)return
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let elapsed=0,last=0,frame=0,inView=false,done=landed
  function draw(time:number){
    if(last)elapsed+=time-last
    last=time
    const progress=elapsed/scene.duration
    if(scene.once&&progress>=1){
      renderer.draw(id,1)
      done=true
      finish()
      return
    }
    renderer.draw(id,progress%1)
    frame=requestAnimationFrame(draw)
  }
  function refresh(){
    cancelAnimationFrame(frame)
    last=0
    if(done||motion.matches)renderer.draw(id,done?1:scene.poster)
    else if(inView&&!document.hidden)frame=requestAnimationFrame(draw)
  }
  const observer=new IntersectionObserver(entries=>{inView=entries.some(e=>e.isIntersecting);refresh()})
  signal.addEventListener('abort',()=>{
    observer.disconnect()
    cancelAnimationFrame(frame)
    motion.removeEventListener('change',refresh)
    document.removeEventListener('visibilitychange',refresh)
  },{once:true})
  motion.addEventListener('change',refresh)
  document.addEventListener('visibilitychange',refresh)
  // Paint before reveal. IntersectionObserver starts playback only once visible.
  if(!done&&!motion.matches)renderer.draw(id,0)
  observer.observe(canvas)
  refresh()
}
export {pennysworthMoments}
