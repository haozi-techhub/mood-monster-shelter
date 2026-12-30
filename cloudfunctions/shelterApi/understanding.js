// Pure, shared by the two Taro targets and the cloud function. Codes map to M-001 ... M-016.
const signals = [
  ['sad', /难过|委屈|低落|自责|好废|不开心/],
  ['hide', /没事(?!做)|无所谓|不在乎|嘴硬/],
  ['tired', /加班|累|硬撑|过载|疲惫|没电|不想干活|提不起劲|低电量|没力气|没(?:有)?精力|精力耗尽/],
  ['angry', /烦躁|好烦|很烦|心烦|暴躁|生气|别烦|吵/],
  ['lost', /迷茫|不知道|从哪开始|脑子很乱/],
  ['defend', /不会懂|防御|否定|受伤/],
  ['busy', /没(?:有)?时间|很忙|没进展|事情好?多|打断|时间太碎/],
  ['polish', /没准备好|再优化|怕做不好|担心做不好|完美|还得改|反复改|反复打磨|再改一遍/],
  ['delay', /明天再|下次再|改天|以后再|拖延|一直在拖|拖到|一拖再拖/],
  ['collect', /收藏|存一下|囤了|囤积/],
  ['judgement', /丢脸|别人怎么看|被评价|不敢发|笑话|看不起我|(?:担心|怕).{0,6}(?:别人觉得|人家觉得|嘲笑|嫌弃|被拒|被笑|看扁|出丑)/],
  ['interest', /没兴趣|三分钟热度|坚持不了|轻易放弃/],
  ['anxiety', /焦虑|好慌|慌|担心|紧张/],
  ['overthink', /复盘|再想想|纠结|反复分析/],
  ['compare', /和别人比|总在比较|比我快|不如别人|别人.{0,4}进度/],
  ['reboot', /重启人生|换工作|换城市|辞职|推翻一切/],
]
const codes = signals.map(([code]) => code)
const priority = ['judgement','defend','compare','polish','collect','interest','reboot','angry','overthink','hide','tired','sad','busy','anxiety','lost','delay']
const choices = {
  energyLevel: ['low','medium','high'], availableMinutes: [2,5,10], signal: codes,
  constraint: ['away','phone','no_screen','no_edit','plan'], intent: ['care','action','listen','pause'],
}
const validSlots = v => v && typeof v === 'object' && !Array.isArray(v) &&
  Object.entries(v).every(([k,x]) => {
    if (Object.prototype.hasOwnProperty.call(choices,k)) return choices[k].includes(x)
    if (k === 'timeLimitSeconds') return Number.isInteger(x) && x >= 0 && x <= 86400
    return ['currentState','targetOutcome','primaryBlocker','progress'].includes(k) && typeof x === 'string' && x.length <= 200
  })

function number(s) {
  if (s === '半') return 0.5
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s)
  const digit = c => '零一二三四五六七八九'.indexOf(c)
  const [a,b] = s.replace(/两/g,'二').split('十')
  return b === undefined ? digit(a) : (a ? digit(a) : 1) * 10 + (b ? digit(b) : 0)
}

function parseLimit(text) {
  let limit
  text = text.normalize('NFKC').replace(/(\d+|[一二两三四五六七八九十]{1,3})\s*分(?:钟)?半钟?/g,
    (_,amount) => String(number(amount)*60+30) + '秒')
  for (const m of text.matchAll(/(\d+(?:\.\d+)?|半|[一二两三四五六七八九十]{1,3})\s*(个?小时|分钟(?!热度)|秒钟?)/g)) {
    const before = text.slice(0,m.index)
    const after = text.slice(m.index+m[0].length)
    if (/(?:开|等|花|用|拖|坐|看|做|刷|过|聊|写|忙|过去|已经|持续|花费)了?\s*$|不是\s*$/.test(before)
        || /^(?:前|后|过去|就过去|了|的会)/.test(after)) continue
    const seconds = number(m[1]) * (/小时/.test(m[2]) ? 3600 : /分钟/.test(m[2]) ? 60 : 1)
    if (seconds >= 0) limit = Math.min(86400,Math.floor(seconds))
  }
  return limit
}

const negation = /^(?:我|也|其实|并|现在|真的|完全|只是|倒|才|根本|并没|已经|一点也|一点都|今天|最近)*(?:不是|并非|没有|没在|不再|不想|不需要|不怕|不担心|不累|不焦虑|不忙|不介意|别再|没法)/
function clauses(text) {
  return text.split(/[。！？!?,，；;\n]|(?:但[是]?|而是|只是|其实|不过|因为|所以|就是)/).map(v=>v.trim()).filter(Boolean)
}
const positive = t => !negation.test(t) || /^(?:我|今天|现在)*(?:不想干活|没有(?:精力|力气)|没有时间)/.test(t)
function detect(text) {
  return priority.find(code => signals[codes.indexOf(code)][1].test(text))
}
function goalOf(parts, expectedSlot) {
  for (const part of [...parts].reverse()) {
    if (/^(?:先想回家第一步|等到家再说|改一下|都不是)$/.test(part)) continue
    if (/不想|不打算|不愿意|不需要|不准备/.test(part)) continue
    if (/投递页面|投递键/.test(part)) return '投递前检查'
    const m = part.match(/^(?:(?:我|今天|现在|就|只|还|是|先|希望|打算|得|需要|想要|想|要|准备|可以|改成|换成)+)(.+)$/)
    const value = (m?.[1] || part).replace(/(?:我)?(?:只有|还有|给我|只剩|剩下|限时).*(分钟|秒|小时).*$/,'').trim()
    if (!value || /^(?:怎么|不|没|有|一直|总|好|太|很|再|在|觉得|担心|怕|休息|缓缓|吐槽|说两句|听|倾诉|做任务|行动|精力|电量|精神|直接行动|材料还得改|让人听)/.test(value)
        || /(?:分钟|秒|小时|写完|改完|已经|刚上|地铁|想想|硬撑|又拖|刚才|说说)/.test(value)) continue
    if (/^给我(?:个|一个)?(?:任务|行动|方案|建议)/.test(value)) continue
    if (/^(?:辞职|换工作|换城市|重启人生)/.test(value)) return '想清楚改变前最在意的事'
    if (/面试/.test(value)) return '准备面试'
    if (/^(?:洗|收拾|整理|打扫|检查|核对|复习|学习|学|看书|读书|跑步|健身|运动|开始|做|给|把|交|改|写|发|准备|投|完成|理清|让自己|练|看完|去|读|背|打|画|拍)/.test(value)
        || /^(?:厨房|房间|周报|报告|简历|作品集|英语|作业|邮件|论文|方案)$/.test(value)) return value
    if ((/想|要|打算|希望|需要/.test(part) || expectedSlot === 'targetOutcome') && !detect(part)
        && !/^(?:随便|还行|一般|好吧|跳过|都不是|只有|地铁上)/.test(value)) return value
  }
}

// Incoming facts are partial. A correction may remove a fact, so callers replace the snapshot.
function mergeSlots(event, model = {}) {
  const slots = {...event.slots}
  const message = event.userMessage.trim()
  if (!message || message === '直接给我方案') return slots
  const parts = clauses(message)
  const affirmed = parts.filter(positive)
  const yes = affirmed.join('，')
  const no = parts.filter(t => !positive(t)).join('，')
  const facts = model.facts || {}
  if (!slots.currentState) slots.currentState = message
  const goal = goalOf(affirmed,event.expectedSlot) || facts.goal
  if (!goal && slots.targetOutcome && no.includes(slots.targetOutcome)) {
    delete slots.targetOutcome
    delete slots.progress
  }
  if (goal && goal !== slots.targetOutcome) {
    if (slots.targetOutcome) {
      delete slots.progress
      if (slots.constraint === 'no_edit') delete slots.constraint
      if (event.revision || /换成|改成|改一下/.test(message)) {
        delete slots.signal
        delete slots.primaryBlocker
      }
    }
    slots.targetOutcome = goal
  }
  const progress = yes.match(/(?:已经|已)?(?:写|改|做|整理|准备|完成|填|交)(?:好|完|过)了?|已经完成/)?.[0] || facts.progress
  if (progress) {
    slots.progress = progress
    if (!goal && /^写|^改/.test(slots.targetOutcome || '')) slots.targetOutcome = slots.targetOutcome.replace(/^[写改]/,'检查')
  }
  else if (/还没(?:写|改|做|开始|完成)|没(?:写|改|做)完/.test(message)) delete slots.progress
  if (!goal && /(?:周报|报告|作品集|简历)/.test(yes) && progress) slots.targetOutcome = '检查' + yes.match(/周报|报告|作品集|简历/)[0]
  if (/到家了|回家了|回到家|可以用电脑/.test(message)) delete slots.constraint
  else if (/先想回家第一步/.test(message)) slots.constraint = 'plan'
  else if (/地铁|不在家|在外面|在路上|没法去厨房|在公交/.test(message)) slots.constraint = 'away'
  else if (/没有文件|没带电脑|只有手机|手机上没/.test(message)) slots.constraint = 'phone'
  else if (/没法看屏幕|不想看屏幕/.test(message)) slots.constraint = 'no_screen'
  else if (/不想再?改|不用再?改|别再改/.test(message)) slots.constraint = 'no_edit'
  else if (model.constraint) slots.constraint = model.constraint.code
  const time = parseLimit(message)
  if (time != null) {
    slots.timeLimitSeconds = time
    delete slots.availableMinutes
    if (time >= 120) slots.availableMinutes = time >= 600 ? 10 : time >= 300 ? 5 : 2
  }
  if (/累|疲惫|没电|低电量|提不起劲|没(?:有)?(?:力气|精力)|精力耗尽/.test(yes)) slots.energyLevel = 'low'
  else if (/精神还行|一般般|精力一般/.test(yes)) slots.energyLevel = 'medium'
  else if (/有精神|有点劲|有劲|电量满/.test(yes)) slots.energyLevel = 'high'
  else if (/不累|没那么累/.test(message)) delete slots.energyLevel
  else if (model.energy) slots.energyLevel = model.energy.code

  if (!slots.signal && slots.primaryBlocker && detect(slots.primaryBlocker)) slots.signal = detect(slots.primaryBlocker)
  if (message === '都不是' || (codes.includes(slots.signal) && (signals[codes.indexOf(slots.signal)][1].test(no) || model.denied?.code === slots.signal))) {
    delete slots.signal
    delete slots.primaryBlocker
  }
  const signal = detect(yes) || model.blocker?.code
  if (signal) {
    slots.signal = signal
    slots.primaryBlocker = affirmed.find(t=>signals[codes.indexOf(signal)][1].test(t)) || model.blocker?.evidence || yes
  }
  slots.intent = explicitIntent(message) || model.intent?.code || slots.intent
  if (!slots.intent) delete slots.intent
  return slots
}

function explicitIntent(message) {
  const yes = clauses(message).filter(positive).join('，')
  if (/等到家再说|稍后再做|暂时先停|先到这里/.test(message)) return 'pause'
  if (/吐槽|只想.{0,8}听我|倾诉|听我说|让我说两句|想抱怨|只想说说/.test(yes)
      || /别.{0,4}(?:建议|行动|任务)|不想.{0,3}(?:任务|行动)|不需要建议|不要给.{0,2}建议/.test(message)) return 'listen'
  if (/先照顾|想休息|想先休息|先缓缓|让自己平静|先平静/.test(yes)) return 'care'
  if (/直接行动|直接开始|现在想(?:做|开始)|给我(?:个|一个)?任务|给我一个行动|想开始行动|想先行动/.test(yes)) return 'action'
}
module.exports = { explicitIntent, codes, validSlots, parseLimit, mergeSlots, clauses, positive, detect }
