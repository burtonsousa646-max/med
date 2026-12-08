import { useEffect, useState } from 'react'
import type { PromoLogo, PromoPhoto } from '../../shared/mvp-promo'
import { offerCropRect } from '../../shared/offer-assets'

export function drawMobileFrame(context:CanvasRenderingContext2D, image:HTMLImageElement, demo:boolean) {
  const {width,height}=context.canvas
  if (demo) {
    // У предметов из демоколлекции прозрачный фон. Вписываем весь силуэт.
    const background=context.createLinearGradient(0,0,width,height)
    background.addColorStop(0,'#f8e8d8')
    background.addColorStop(1,'#cfaeaa')
    context.fillStyle=background
    context.fillRect(0,0,width,height)
    const scale=Math.min(width*.83/image.naturalWidth,height*.88/image.naturalHeight)
    const w=image.naturalWidth*scale, h=image.naturalHeight*scale
    context.drawImage(image,(width-w)/2,(height-h)/2,w,h)
    return
  }
  const crop=offerCropRect(image.naturalWidth,image.naturalHeight,1.5,1,50,50)
  context.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,width,height)
}

async function decode(src:string) {
  const image=new Image()
  image.src=src
  await image.decode()
  return image
}

function luminance(image:HTMLImageElement, x:number, y:number, width:number, height:number) {
  const sample=document.createElement('canvas')
  sample.width=sample.height=12
  const ctx=sample.getContext('2d')!
  ctx.drawImage(image,x,y,width,height,0,0,12,12)
  const {data}=ctx.getImageData(0,0,12,12)
  let sum=0, weight=0
  for(let i=0;i<data.length;i+=4) {
    const alpha=data[i+3]/255
    sum+=alpha*(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])
    weight+=alpha
  }
  return weight ? sum/weight : 255
}

async function composeLogo(photo:PromoPhoto, logo:PromoLogo):Promise<PromoPhoto> {
  const [scene,mark]=await Promise.all([decode(photo.src),decode(logo.src)])
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('Не удалось открыть изображение')
  canvas.width=scene.naturalWidth
  canvas.height=scene.naturalHeight
  const {width,height}=canvas
  ctx.drawImage(scene,0,0)
  // Промпт резервирует лицевую поверхность в центре. На своём фото знак стоит в нижнем углу.
  const scale=Math.min(width*.26/mark.naturalWidth,height*.16/mark.naturalHeight)
  const w=mark.naturalWidth*scale,h=mark.naturalHeight*scale
  const x=photo.mobileCreative ? (width-w)/2 : width*.94-w
  const y=photo.mobileCreative ? height*.6-h/2 : height*.92-h
  const ink=luminance(mark,0,0,mark.naturalWidth,mark.naturalHeight)
  if(Math.abs(ink-luminance(scene,x,y,w,h))<83) {
    const pad=height*.018
    ctx.fillStyle=ink>128?'#221f24':'#fffaf1'
    ctx.beginPath()
    ctx.roundRect(x-pad,y-pad,w+2*pad,h+2*pad,pad*.65)
    ctx.fill()
  }
  ctx.drawImage(mark,x,y,w,h)
  for(const quality of [.9,.78,.58,.4]) {
    const src=canvas.toDataURL('image/webp',quality)
    if(src.length<=550_000)return {...photo,src}
  }
  throw new Error('Не удалось сохранить логотип на изображении')
}

export function useCreativePhoto(photo:PromoPhoto|undefined,logo:PromoLogo|undefined) {
  const [ready,setReady]=useState<{base:string;logo:string;photo?:PromoPhoto;error?:string}>()
  useEffect(()=>{
    if(!photo || !logo)return
    let active=true
    const key={base:photo.src,logo:logo.src}
    composeLogo(photo,logo).then(result=>{if(active)setReady({...key,photo:result})},
      ()=>{if(active)setReady({...key,error:'Не удалось добавить логотип. Замените файл или снимите флажок «Логотип на изображении».'})})
    return ()=>{active=false}
  },[photo,logo])
  if(!photo || !logo)return {photo,pending:false,error:''}
  const current=ready?.base===photo.src && ready.logo===logo.src ? ready : undefined
  return {photo:current?.photo,pending:!current,error:current?.error??''}
}
