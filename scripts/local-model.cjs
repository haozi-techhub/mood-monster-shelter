// Injected only in local tests. No provider access.
module.exports = async(_url,options)=>{
    const input=JSON.parse(JSON.parse(options.body).messages[1].content)
    if (process.argv.includes('--slow') || input.userMessage.includes('模拟慢回应')) {
      await new Promise(resolve=>setTimeout(resolve,6200))
    }
    const result=input.version===2 ? {version:2,risk:false,reply:'这份在意被看见了，我们慢慢来。'} : {reply:'这份在意被看见了，我们慢慢来。'}
    if(input.version===2 && input.userMessage.includes('整理书架') && input.userMessage.includes('总往后挪')) {
      result.blocker={code:'delay',evidence:'总往后挪'}
      result.task={title:'给书架腾出一点空间',firstStep:'从书架上挑一本放歪的书摆正。',completionCriterion:'书架上有一本书已经摆正。',rationale:'只动一本就可以先停下。'}
    }
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}),{status:200})
  }
