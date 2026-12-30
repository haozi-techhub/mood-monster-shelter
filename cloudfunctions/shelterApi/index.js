const {loadConfig,configured}=require('./config')
const {cloudRepository}=require('./repository')
const {createHandler}=require('./http')
let handler
exports.main=async event=>{
  try {
  if(!handler) {
    const config=loadConfig()
    let repo=null
    if(configured(config)) {
      const cloudbase=require('@cloudbase/node-sdk')
      repo=cloudRepository(cloudbase.init({env:config.envId,timeout:5000}).database())
    }
    handler=createHandler({repo,config})
  }
  return await handler(event)
  } catch { return {statusCode:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify({ok:false,error:{code:'UNAVAILABLE'}}),isBase64Encoded:false} }
}
