import { install } from '@puppeteer/browsers'
import { versions, options } from '../src/browser/versions.js'
for (const [browser,list] of Object.entries(versions)) {
  for (const version of list) {
    if(process.argv[2] && process.argv[2] !== browser) continue
    console.log('Installing',browser,version)
    try {await install(options(browser,version))}
    catch(error) {console.error(error.message); process.exitCode=1}
  }
}
