import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { extractRequisites } from '../shared/extract-requisites.ts'
import type { ContractAttachment } from '../shared/campaign-contract.ts'

const run=promisify(execFile)
export async function readContractFile(file:ContractAttachment,signal:AbortSignal) {
  const dir=await mkdtemp(join(tmpdir(),'partner-requisites-'))
  const pdf=file.type==='application/pdf'
  const path=join(dir,pdf?'card.pdf':file.type==='image/png'?'card.png':'card.jpg')
  const options={timeout:25_000,signal,maxBuffer:1024*1024}
  try {
    await writeFile(path,Buffer.from(file.base64,'base64'),{mode:0o600})
    let text=''
    if(process.platform==='darwin'){
      const script=fileURLToPath(new URL('./contract-file.swift',import.meta.url))
      const moduleCache=join(tmpdir(),'beepartners-swift-modules')
      text=(await run('/usr/bin/swift',['-module-cache-path',moduleCache,script,path],{...options,timeout:90_000})).stdout
    }else{
      const recognize=async(image:string)=>(await run('tesseract',[image,'stdout','-l','rus+eng'],options)).stdout
      if(pdf){
        const pages=(await run('pdftotext',['-layout','-f','1','-l','5',path,'-'],options)).stdout.split('\f')
        if(pages.at(-1)==='')pages.pop()
        for(const [index,page] of pages.slice(0,5).entries()){
          if(/[А-Яа-яЁё]{2}/u.test(page))text+='\n'+page
          else {
            const number=String(index+1), output=join(dir,'page-'+number)
            await run('pdftoppm',['-f',number,'-l',number,'-singlefile','-scale-to','1800','-png',path,output],options)
            text+='\n'+await recognize(output+'.png')
          }
        }
      } else text=await recognize(path)
    }
    return extractRequisites(text)
  }finally{await rm(dir,{recursive:true,force:true})}
}
