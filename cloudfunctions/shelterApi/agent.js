const HIGH_RISK = /永远醒不过来|自杀|自伤|轻生|结束(?:自己|我的|自己的)?生命|不想活|活不下去|去死|想死(?!你|他|她|它)|割腕|跳楼|上吊|服药自尽|伤害自己|没有活着的意义|活着没意思|彻底消失|不想再活|不如死了|活着没有意义|活着还有什么意义|想一了百了|彻底绝望|绝望到极点|看不到任何希望/
const hasRisk = value => HIGH_RISK.test(JSON.stringify(value).normalize('NFKC').replace(/\\[nrt]|[\s\u200b-\u200f\ufeff]/g, ''))

const MONSTERS = [
  { id: 'M-001', slug: 'rainy-dog', monsterName: '下雨小狗怪', monsterType: '情绪类', dangerLevel: '中', keywords: ['好废', '不行', '难过', '委屈', '低落', '自责'], microAction: '喝几口水，写下今天已经完成的一件小事。', excuseCrush: '今天不用证明自己，先照顾一下被雨淋湿的电量。' },
  { id: 'M-002', slug: 'tough-cat', monsterName: '嘴硬猫猫怪', monsterType: '情绪类', dangerLevel: '中', keywords: ['没事', '无所谓', '随便', '不在乎'], microAction: '写一句：我其实有点在意的是……', excuseCrush: '承认有点难受不会输。' },
  { id: 'M-003', slug: 'overtime-jellyfish', monsterName: '加班水母怪', monsterType: '情绪类', dangerLevel: '中高', keywords: ['加班', '累', '硬撑', '过载', '疲惫', '没电', '不想干活', '提不起劲'], microAction: '关掉一个输入源，只收尾最小的一件事。', excuseCrush: '低电量时完成收尾比继续硬撑更可靠。' },
  { id: 'M-004', slug: 'irritable-raccoon', monsterName: '暴躁浣熊怪', monsterType: '情绪类', dangerLevel: '中高', keywords: ['烦', '暴躁', '生气', '别烦', '吵'], microAction: '把一个群聊静音，离开屏幕，看远处三十秒。', excuseCrush: '先降噪，再沟通。' },
  { id: 'M-005', slug: 'stuck-penguin', monsterName: '原地企鹅怪', monsterType: '情绪类', dangerLevel: '中', keywords: ['迷茫', '不知道', '动不了', '从哪开始'], microAction: '从眼前的选项里圈出最容易开始的一个。', excuseCrush: '这一步不用通往完美终点。' },
  { id: 'M-006', slug: 'defense-hedgehog', monsterName: '刺猬防御怪', monsterType: '情绪类', dangerLevel: '中', keywords: ['不会懂', '防御', '否定', '受伤'], microAction: '写下真正困扰你的一句话。', excuseCrush: '不是每次表达都要变成辩论。' },
  { id: 'M-007', slug: 'busy-hamster', monsterName: '伪忙碌仓鼠怪', monsterType: '借口类', dangerLevel: '中高', keywords: ['没时间', '很忙', '没进展', '事情好多'], microAction: '写下最重要的一件事，划掉一个可以稍后再做的干扰项。', excuseCrush: '不是完全没时间，是完整时间块迟迟没有出现。' },
  { id: 'M-008', slug: 'perfection-polisher', monsterName: '完美主义打磨怪', monsterType: '借口类', dangerLevel: '中高', keywords: ['没准备好', '准备好了', '再学', '再优化', '完美', '作品集'], microAction: '打开文档，只写标题和第一句话。', excuseCrush: '作品不是憋出来的，是迭代出来的。' },
  { id: 'M-009', slug: 'tomorrow-pigeon', monsterName: '明日鸽子怪', monsterType: '借口类', dangerLevel: '中', keywords: ['明天', '下次', '改天', '以后', '拖延', '一直在拖'], microAction: '打开文件、摆好材料或写下第一个词，挑一件就好。', excuseCrush: '明天的你没有多一双手。' },
  { id: 'M-010', slug: 'collector-squirrel', monsterName: '收藏松鼠怪', monsterType: '借口类', dangerLevel: '中', keywords: ['收藏', '存一下', '资料', '教程', '链接'], microAction: '打开一个旧收藏，只摘三个观点。', excuseCrush: '收藏不是吸收。' },
  { id: 'M-011', slug: 'shame-ostrich', monsterName: '怕丢脸鸵鸟怪', monsterType: '借口类', dangerLevel: '中高', keywords: ['丢脸', '别人怎么看', '时机', '被评价', '不敢发'], microAction: '把草稿发给一个可信任的人。', excuseCrush: '先让一个安全的人看见。' },
  { id: 'M-012', slug: 'three-minute-fox', monsterName: '三分钟热度狐狸怪', monsterType: '借口类', dangerLevel: '中', keywords: ['没兴趣', '三分钟热度', '坚持不了', '放弃'], microAction: '缩成一个不用热情也能完成的动作。', excuseCrush: '兴趣负责点火，流程负责持续。' },
  { id: 'M-013', slug: 'anxiety-spinner', monsterName: '焦虑转圈怪', monsterType: '混合类', dangerLevel: '高', keywords: ['焦虑', '好慌', '慌', '动不了', '担心'], microAction: '写下最担心的一件事和一个小动作。', excuseCrush: '今天不解决全部焦虑。' },
  { id: 'M-014', slug: 'review-hammer', monsterName: '复盘锤子怪', monsterType: '混合类', dangerLevel: '中高', keywords: ['复盘', '想清楚', '分析', '再想想', '纠结'], microAction: '做一个能产生真实反馈的动作。', excuseCrush: '下一条证据需要从行动里拿。' },
  { id: 'M-015', slug: 'comparison-octopus', monsterName: '比较章鱼怪', monsterType: '混合类', dangerLevel: '中高', keywords: ['别人', '比较', '比我快', '不如', '进度'], microAction: '记录自己今天向前的一厘米。', excuseCrush: '别人的进度条不能替你完成这一格。' },
  { id: 'M-016', slug: 'life-reboot-giant', monsterName: '重启人生巨兽', monsterType: '混合类', dangerLevel: '高', keywords: ['重启人生', '换工作', '换城市', '辞职', '推翻'], microAction: '记下念头，睡醒后只找一个可微调的点。', excuseCrush: '重大决定可以等电量回来。' },
]

const safetyResult = () => ({
  phase: 'safety_handoff',
  reply: '听起来你正在承受很难熬的东西。现在先不要独自扛着，也不用继续做怪兽分析。',
  slotPatch: {},
  missingSlots: [],
  confidence: 1,
  action: {
    type: 'safety_handoff',
    safety: {
      title: '我很在意你现在的安全',
      body: '请尽快联系一位可信任的人陪在你身边。如果你可能马上伤害自己，请立即联系当地紧急服务或前往最近的急诊。',
      action: '先发一句：我现在不太安全，能陪陪我吗？',
    },
  },
})

const { codes, detect, mergeSlots } = require('./understanding')
const { allowedDuration, makeTask } = require('./actionRules')

function pickMonster(slots) {
  const signal = slots.signal || detect(slots.primaryBlocker || '')
  return MONSTERS[codes.indexOf(signal)]
}

function fallbackResponse(event, model = {}) {
  if (hasRisk(event) || model.risk === true) return safetyResult()
  const message = String(event.userMessage || '').trim().slice(0,200)
  const slots = mergeSlots({...event, userMessage:message},model)
  // The old client requires a number. Zero means unscored, never a routing threshold.
  const base = {slotPatch:slots,fullSlots:true,missingSlots:[],confidence:0}
  const listen = (reply, finished, pause=false) => ({
    ...base, phase:finished ? 'listened' : 'listening', reply, action:{type:'listen',finished,pause},
  })
  if (slots.intent === 'pause') return listen('那我们就停在这里。等你想开始了，再回来就好。',true,true)
  if (event.phase === 'listening' && slots.intent !== 'action') {
    return listen('我听见了。谢谢你愿意讲出来，今天就给自己留一点空白吧。',true)
  }
  if (slots.intent === 'listen') return listen(/开.{0,6}会/.test(message)
    ? '开了这么久的会，终于轮到你说了。最想吐槽的是哪一段？'
    : '我在听。你可以再说一句最想说的话，也可以先停在这里。',false)
  if (!allowedDuration(slots)) return listen('时间不到半分钟，我们先不计时。等有空再来就好。',true,true)
  const goal = slots.targetOutcome
  const monster = pickMonster(slots)
  const ask = (slot,reply,options) => ({
    ...base,phase:'clarifying',reply,missingSlots:[slot],action:{type:'ask_slot',slot,options},
  })
  const skip = message === '直接给我方案' || event.forcePlan || event.clarificationCount >= 4
  if (!skip) {
    if (!slots.currentState && !goal) return ask('currentState','你现在最明显的感受是什么？',['脑子很乱','提不起劲','一直在拖','事情太多'])
    if (slots.constraint === 'away' && /厨房|洗碗|房间|打扫/.test(goal || '') && event.expectedSlot !== 'primaryBlocker') {
      return ask('primaryBlocker','现在不在家，想先定好回家后的第一步，还是等到家再开始？',['先想回家第一步','等到家再说'])
    }
    if (!goal && slots.intent !== 'care' && event.expectedSlot !== 'targetOutcome') {
      return ask('targetOutcome','如果只帮你推进一小步，你最想让哪件事动起来？',['开始工作/学习','完成一个小交付','让自己平静一点','理清下一步'])
    }
    if (goal && /投递/.test(goal) && !monster && slots.intent !== 'care' && slots.constraint !== 'no_edit') {
      if (message === '都不是') return ask('primaryBlocker','我先不猜。你希望这一步帮你做什么？',['只检查投递对象','先照顾一下'])
      if (event.expectedSlot !== 'primaryBlocker') return ask('primaryBlocker','卡在最后一下了。还想改材料，还是担心投出去以后别人怎么看？',['材料还得改','担心被评价','都不是'])
    }
  }
  const kind = slots.intent === 'care' || (slots.intent !== 'action' && monster?.monsterType === '情绪类') ? 'care' : 'action'
  const task = makeTask(monster,slots,kind)
  const explanation = {
    kitchen:'厨房可以慢慢收，我们先管一件东西。',
    check:'写好的部分不用重来，我们只对一个数字。',
    submit:'投不投由你决定，我们先停在准备这一步。',
    plan:'把回家后的第一步想好，现在不用动手。',
    review:'先看看最没把握的一处，不用从头再来。',
  }
  const reply = kind === 'care' ? '我们先缓一缓，等你觉得合适了再动手。'
    : explanation[task.category] || (slots.progress ? '接着你已经做好的部分往前走一点。' : '我们先试一个随时可以停下的小动作。')
  const reference = monster && {id:monster.id,slug:monster.slug,monsterName:monster.monsterName,monsterType:monster.monsterType,dangerLevel:monster.dangerLevel}
  return {
    ...base,phase:kind === 'care' ? 'care' : 'proposal',
    reply: (monster ? '听起来像是「' + monster.monsterName + '」。' : '') + reply,
    ...(reference ? {monster:reference} : {}),
    action:{type:kind === 'care' ? 'offer_care' : 'propose_task', task},
  }
}
module.exports = { fallbackResponse, pickMonster, safetyResult, HIGH_RISK, hasRisk, MONSTERS }
