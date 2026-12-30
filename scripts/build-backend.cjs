const {mkdirSync,copyFileSync,rmSync}=require('node:fs')
const {join}=require('node:path')
const root=join(__dirname,'..'),dest=join(root,'dist','cloudfunctions')
for(const [name,files] of Object.entries({shelterApi:['index.js','http.js','config.js','errors.js','access.js','quota.js','repository.js','agent.js','understanding.js','actionRules.js','interpret.js','understanding.schema.json','provider.js','validation.js','reply.schema.json','package.json','package-lock.json'],runActionAgent:['index.js','package.json'],analyzeMood:['index.js','package.json']})) {
 const target=join(dest,name);rmSync(target,{recursive:true,force:true});mkdirSync(target,{recursive:true})
 for(const file of files)copyFileSync(join(root,'cloudfunctions',name,file),join(target,file))
}
console.log('Backend source packages prepared in dist/cloudfunctions (without credentials, tests or local database adapter). Install dependencies in the deployment environment.')
