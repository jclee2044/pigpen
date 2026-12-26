import base from './playwright.config'
import {resolve} from 'node:path'

const port=19831
const baseURL='http://127.0.0.1:'+port
export default {...base,testDir:'./tests/moments',use:{...base.use,baseURL,serviceWorkers:'block' as const},
  webServer:{command:resolve('../backend/.venv/bin/python')+' ../tools/run_test_api.py --port '+port+' --static',
    url:baseURL+'/api/v1/health',reuseExistingServer:false}}
