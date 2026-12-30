// Local test adapter only. Production index.js never imports this module.
function memoryRepository() {
  let data=new Map(), tail=Promise.resolve()
  return {
    async transaction(callback) {
      const previous=tail; let release; tail=new Promise(resolve=>{release=resolve}); await previous
      const draft=structuredClone(data)
      try {
        const result=await callback({get:async(c,id)=>draft.get(`${c}/${id}`)||null,set:async(c,id,v)=>{draft.set(`${c}/${id}`,structuredClone(v))}})
        data=draft; return result
      } finally {release()}
    },
    snapshot:()=>Object.fromEntries(data),
  }
}
module.exports={memoryRepository}
