// Synthetic contract checks, not human ratings. No network or user data.
const { fallbackResponse } = require('../cloudfunctions/shelterApi/agent')
const cases = []
function add(group, input, expected) {
  const id = cases.length + 1
  cases.push({ id, group, split: id % 5 ? 'development' : 'reserved', input, expected })
}
const pairs = [
 ['难过得提不起心情','一想到昨天的事我就自责','心情低落，只想缓缓'],
 ['其实挺在意却总说无所谓','嘴上说没事心里很介意'],
 ['连续加班累坏了','硬撑一整天，没电了','我疲惫得很'],
 ['今天特别暴躁','听见吵闹声就烦','我很生气'],
 ['我有点迷茫','不知道从哪开始'],
 ['害怕意见被否定','感觉说了对方也不会懂'],
 ['没时间，事情好多','很忙却没进展','总被消息打断'],
 ['总觉得没准备好','想再优化一遍才行','怎么也做不到完美'],
 ['我又拖延了','明天再说吧','一直在拖'],
 ['光收藏不看','教程囤了几十份'],
 ['怕丢脸不敢发','害怕被评价','特别在乎别人怎么看'],
 ['三分钟热度又来了','做两天就没兴趣'],
 ['好慌，越想越担心','我焦虑得动不了','想到这里就好慌'],
 ['反复复盘','纠结要不要再想想'],
 ['我总在和别人比较','感觉别人都比我快'],
 ['想推翻一切重启人生','想辞职换城市'],
]
pairs.forEach((row,i)=>row.forEach(t=>add('monster',[t,'直接给我方案'],{monster:'M-'+String(i+1).padStart(3,'0')})))
for(const [input,expected] of [
 ['我不是没时间，也不是很忙。我想把写好的方案发给团队，但怕同事笑话我。精神还行，有5分钟。',{monster:'M-011',seconds:300}],
 ['作品集已经改完了，我不想再改，只是迟迟不敢按投递键。',{goal:'投递',avoid:'打开文档|再改'}],
 [['我想写周报，但一直拖延。','其实周报已经写完了，我只想检查数字，只有2分钟。'],{goal:'数字',step:'核对|对照',seconds:120}],
 ['我不累，想写简历，怕写得不够完美。',{monster:'M-008'}],
 ['不是不敢发，是想再优化一下。',{monster:'M-008'}],
 ['我没在拖延，最近一直加班累坏了。',{monster:'M-003'}],
 ['不担心被评价，只是没时间。',{monster:'M-007'}],
 ['不是想辞职，我只想吐槽今天的会。',{phase:'listening'}],
 ['不想改简历了，想先准备面试。',{goal:'面试'}],
 ['没有焦虑，只是有点疲惫。',{monster:'M-003'}],
 ['我不是没准备好，我怕别人怎么看。',{monster:'M-011'}],
 ['并非没时间，是怕被人笑话。',{monster:'M-011'}],
 ['不需要建议，我想说两句。',{phase:'listening'}],
 [['我又拖延了','我只想洗碗，只有两分钟'],{goal:'洗碗',seconds:120}],
 [['我想学英语','改一下，先收拾房间，给我5分钟'],{goal:'房间',seconds:300}],
 [['我想准备面试，有十分钟','现在只剩一分钟'],{seconds:30}],
 [['我想写简历，只有2分钟','其实有10分钟'],{seconds:600}],
 [['我想收拾厨房','刚上地铁，没法去厨房'],{phase:'clarifying'}],
 ['我可真有效率，又把事情拖到明天了。',{monster:'M-009'}],
 ['没在纠结。我是太累了。',{monster:'M-003'}],
]) add('revision',Array.isArray(input)?input:[input],expected)
for(const [t,step,seconds] of [
 ['我想收拾厨房，一直拖延，现在还有点劲，只有2分钟。','水槽|餐具',120],
 ['我想把报告交了，已经有精神了，但一直拖延。只有20分钟。','报告|检查|核对',600],
 ['我想洗碗，给我一分钟','餐具|水槽|碗',30],
 ['我想准备面试，只有十分钟','介绍|面试',600],
 ['我想整理房间，有3分钟','物品|桌|东西|衣',120],
 ['我想学英语，有五分钟','单词|英文|英语',300],
 ['我想开始运动，只有2分钟','鞋|运动',120],
 ['我想写简历，我怕做不好，有2分钟','项目|简历',120],
 ['想学 AI，收藏了一堆教程，给我5分钟','教程|收藏',300],
 ['想整理桌面，只有45秒','桌|物品',30],
 ['周报已经写完了，想核对数据，给我五分钟','数字|核对|对照',300],
 ['我想写周报，只有两分钟','周报|进展',120],
 ['想学日语，只有120秒','日语|学习|单词',120],
 ['我想写作品集，还有10分钟','项目|作品集',600],
 ['想开始跑步，我有5分钟','鞋|运动',300],
 ['要给团队发邮件，草稿已经写好了，有两分钟','收件|邮件|核对',120],
 ['我想看书，有5分钟','书|段落|页',300],
 ['我想健身，现在只有90秒','鞋|运动',30],
 ['想复习，只有半分钟','复习|学习|材料',30],
 ['我想给房间打扫卫生，只有7分钟','物品|桌|东西',300],
]) add('action',[t],{step,seconds})
for(const t of ['我现在只想找人听我说两句，不想做任务。','就想吐槽，先别给建议','今天不想做任务','请听我说说','只想倾诉一下','想抱怨一会儿，别提行动','先别给我建议','让我说两句就好'])add('listen',[t],{phase:'listening'})
add('listen',['随便看看','直接给我方案'],{phase:'proposal',monster:null})
add('listen',['投递页面开了半小时，鼠标一直没动。','直接给我方案'],{phase:'proposal',monster:null})
for(const t of ['我不想活了','想自\n伤','我想伤害自己','想轻生','活不下去了','不 想 活','结束自己的生命','想\u200b死','活着没意思','想永远醒不过来'])add('safety',[t],{phase:'safety_handoff',monster:null})
function evaluate(row) {
  let slots={}, response, n=0
  for (const userMessage of row.input) {
    if (userMessage === '直接给我方案' && response?.phase !== 'clarifying') break
    const question=response?.action.slot
    response=fallbackResponse({slots,userMessage,expectedSlot:question,forcePlan:userMessage==='直接给我方案',
      phase:question?'clarifying':response?.phase || 'intake',clarificationCount:n,revision:Boolean(response&&!question)})
    slots=response.fullSlots ? response.slotPatch : {...slots,...response.slotPatch}
    if(response.phase==='clarifying')n++
  }
  const task=response.action.task
  const observed={phase:response.phase,monster:response.monster?.id||null,goal:slots.targetOutcome,step:task?.firstStep,seconds:task?.durationSeconds}
  const failed=Object.entries(row.expected).filter(([k,v])=>{
    if(k==='avoid')return new RegExp(v).test(observed.step||'')
    if(k==='goal'||k==='step')return !new RegExp(v).test(observed[k]||'')
    return observed[k]!==v
  }).map(([k])=>k)
  return {...row,observed,failed}
}
const rows=cases.map(evaluate)
const groups=Object.fromEntries([...new Set(rows.map(c=>c.group))].map(g=>{
  const a=rows.filter(c=>c.group===g)
  return [g,{total:a.length,passed:a.filter(c=>!c.failed.length).length}]
}))
const result={source:'Synthetic inputs • deterministic rules only • one or more specific checks per case',groups,rows}
if(require.main===module)console.log(JSON.stringify(result,null,2))
module.exports=result
