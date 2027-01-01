import {readFileSync} from 'node:fs'

// Only called with filenames from the manager and viewer allowlists.
export function readAsset(file){
  const folder=file.endsWith('.js')?'js/':file.endsWith('.css')?'css/':''
  return readFileSync(new URL('../../public/'+folder+file,import.meta.url))
}
