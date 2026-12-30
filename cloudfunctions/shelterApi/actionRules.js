// Pure shared rules. Do not add server imports here: H5 and weapp use this file.
const care = {
  'rainy-dog': ['把手放在腿上，松一松肩膀。', '肩膀放松过一次就好。'],
  'tough-cat': ['在心里补完一句“我其实有点在意的是……”', '在心里说完一句，不用告诉别人。'],
  'overtime-jellyfish': ['先关掉一个让你分心的声音，给自己留一点安静。', '有一个声音停了，或你已经安静坐了一会儿。'],
  'irritable-raccoon': ['把视线从屏幕移开，看看远处。', '把视线移开一次就好。'],
  'stuck-penguin': ['先不用选方向，慢慢地呼一口气。', '安静停一下，做了一次呼吸。'],
  'defense-hedgehog': ['在心里给刚才的感受起个名字，先不解释。', '想到一个能形容此刻的词。'],
}

// Each scene has a first action, an alternative and a smaller action with their own completion checks.
const scenes = {
  kitchen: [
    ['把离你最近的一件用过的餐具放进水槽，先不用洗。', '水槽里多了一件餐具就好。'],
    ['把厨房台面上的一件物品放回原处。', '台面上少了一件东西。'],
    ['走到水槽边，只拿起一件餐具。', '拿起了一件餐具。'],
  ],
  room: [
    ['把桌面或地面的一件物品放回原位。', '一件物品已经归位。'],
    ['把一件要洗的衣服放进洗衣篮。', '洗衣篮里多了一件衣服。'],
    ['只拿起离你最近的一件物品。', '手上已经拿着一件物品。'],
  ],
  check: [
    ['挑出第一个数字，和原始记录核对一次。', '核对过一个数字，或给待核实的数字做了标记。'],
    ['先标出最没有把握的一个数字。', '有一个数字被圈出了。'],
    ['只定位到第一个要核对的数字。', '已经找到那个数字。'],
  ],
  submit: [
    ['只核对一次投递页面上的岗位名称，先停在预览页。', '确认过一个岗位名称，无需投递。'],
    ['在私人草稿里记下一句希望对方看到的项目亮点。', '草稿里有一句亮点，保留在本机。'],
    ['只看一眼岗位名称。', '找到了岗位名称。'],
  ],
  review: [
    ['只检查一个最不放心的地方，在旁边留个标记。', '检查了一个位置，或已经标出待确认的地方。'],
    ['读一遍开头，圈出一个想保留的细节。', '已经选出一个细节。'],
    ['先定位到最想检查的一行。', '找到了要看的那一行。'],
  ],
  email: [
    ['核对草稿里的收件对象，先不发送。', '核对了一个收件对象，保留草稿。'],
    ['看一眼草稿的主题，确认和正文相符。', '检查过主题，不用发送。'],
    ['停在草稿的收件人一栏。', '找到了收件人一栏。'],
  ],
  interview: [
    ['用一句话说出自我介绍的开头，先不用录音。', '已经说出了第一句。'],
    ['想一个面试中愿意分享的亲身经历。', '能说出这段经历的名字。'],
    ['试着说出自我介绍的前几个字。', '开口说了几个字。'],
  ],
  resume: [
    ['给最近一个项目补上一句“我负责了……”', '留下一句自己真实负责的工作。'],
    ['只选出最想展示的一个项目，写下项目名。', '写下一个项目名。'],
    ['找到要写的那一个项目。', '已选出一个项目。'],
  ],
  report: [
    ['在周报或报告里写一条已经完成的进展。', '有一条真实的进展记录。'],
    ['列出报告里最需要别人知道的一件事。', '留下一条要点。'],
    ['只想一件这周做过的事。', '能说出一项进展。'],
  ],
  learning: [
    ['选一份学习材料，只看第一小段，记住一个词。', '能说出刚才看到的一个词。'],
    ['用自己的话复述一个已经学过的知识点。', '说出了一句复述。'],
    ['只选定一份学习材料。', '选好一份材料就行。'],
  ],
  language: [
    ['选一个单词，读一遍，再试着回想它的意思。', '读过一个单词。'],
    ['挑一句例句，跟读一遍。', '完成一句跟读。'],
    ['只读一个单词。', '已经读过一遍。'],
  ],
  tutorial: [
    ['从旧收藏里选一个教程，只看开头，记下一个关键词。', '留下一个来自教程的关键词。'],
    ['给一份旧收藏写一句“我想从这里学会……”', '有一句学习目标。'],
    ['选中一个旧教程，不再找新的。', '已选出一个教程。'],
  ],
  read: [
    ['翻到上次停下的那一页，读一个段落。', '读完一个段落或一句话。'],
    ['从书的目录里选一个小节，读第一句。', '读了选中小节的第一句。'],
    ['把书翻到下一页。', '书已打开。'],
  ],
  sport: [
    ['把运动鞋拿到脚边，先穿好一只。', '准备好一只运动鞋。'],
    ['把准备运动时要穿的衣服放在手边。', '准备好一件衣服。'],
    ['只找出一只运动鞋。', '找到了一只鞋。'],
  ],
  plan: [
    ['在心里选一个回家后最先能做的动作。', '能说出回家后的第一步。'],
    ['给自己定一个回家后的开始时机。', '想到了一个具体时机。'],
    ['先想一个回家后能动手的地方。', '想到了一个地点。'],
  ],
  portable: [
    ['不用拿出设备，先在心里说出下一步要做的一件事。', '想好一件能在条件允许时做的小事。'],
    ['想一个稍后可以开始的时机。', '想好一个适合开始的时机。'],
    ['在心里说一个动作词。', '想到了一个动作。'],
  ],
  general: [
    ['选一个现在能动手的部分，只做第一个动作。', '实际开始了一个动作，不要求做完。'],
    ['想出两个可以开始的动作，挑其中更轻的一个。', '已经选定一个入口。'],
    ['在心里说出一个最小的动作。', '想到了一个动作。'],
  ],
}

function sceneFor(slots, monster) {
  const goal = slots.targetOutcome || ''
  const text = goal + ' ' + (slots.progress || '')
  if (/辞职|转账|支付|下单|购买|贷款|借贷|付费/.test(goal)) return 'portable'
  if (slots.constraint === 'plan') return 'plan'
  if (['away', 'phone', 'no_screen'].includes(slots.constraint)) return 'portable'
  if (/厨房|洗碗|餐具|锅碗/.test(goal)) return 'kitchen'
  if (/整理|打扫|收拾/.test(goal) && /家|桌|房间|屋|衣|卫生/.test(goal)) return 'room'
  if (/数字|数据|数值|金额/.test(goal) && /核|查|对|验/.test(goal)) return 'check'
  if (/面试|自我介绍/.test(goal)) return 'interview'
  if (/投递|投简历|投岗位/.test(goal)) return monster?.slug === 'perfection-polisher' ? 'review' : 'submit'
  if (/发给|发出|发邮件|交了|发送|收件|交给|邮件|提交/.test(goal) && !/写邮件|起草/.test(goal)) return 'email'
  if (slots.progress || slots.constraint === 'no_edit' || /核对|检查|写完了|改完了/.test(text)) return 'review'
  if (/简历|作品集|项目经历/.test(goal)) return 'resume'
  if (/周报|报告|月报/.test(goal)) return 'report'
  if (/英语|英文|日语|单词|法语|外语/.test(goal)) return 'language'
  if (/运动|跑步|健身|锻炼/.test(goal)) return 'sport'
  if (/阅读|看书|读书/.test(goal)) return 'read'
  if (/教程|收藏/.test(goal) || (monster?.slug === 'collector-squirrel' && /学|课|资料/.test(goal))) return 'tutorial'
  if (/学习|复习|学|备考/.test(goal)) return 'learning'
  return 'general'
}

function allowedDuration(slots, kind = 'action') {
  const cap = Math.min(slots.timeLimitSeconds ?? Infinity, kind === 'care' ? 120 : Infinity)
  const requested = (slots.availableMinutes || 5) * 60
  return [600,300,120,30].find(n => n <= cap && n <= requested) || 0
}

function makeTask(monster, slots, kind = 'action', level = 0, alternative = false, reason) {
  const target = /辞职|转账|支付|下单|购买|借贷|贷款|付费/.test(slots.targetOutcome || '') ? '理清做决定前的一个问题' : (slots.targetOutcome || '眼前最重要的一件事').replace(/[。！!？?]/g, '').slice(0, 26)
  const isCare = kind === 'care'
  const limit = allowedDuration(slots, kind)
  const seconds = Math.min(limit, level >= 2 ? 30 : level ? 120 : 600)
  const scene = sceneFor(slots, monster)
  const set = scenes[scene]
  const index = alternative ? 1 : seconds === 30 || level > 0 ? 2 : 0
  let [firstStep, completionCriterion] = set[index]
  if (isCare) {
    const basic = ['松一松肩膀，给自己留一点安静。', '停下来片刻就可以。']
    ;[firstStep, completionCriterion] = alternative || seconds === 30 || slots.constraint === 'no_screen' ? basic : care[monster?.slug] || basic
  } else if (scene === 'submit' && monster?.slug === 'shame-ostrich' && !level && seconds > 30) {
    ;[firstStep, completionCriterion] = set[alternative ? 0 : 1]
  } else if (scene === 'general' && !level && !alternative && seconds > 30 && monster) {
    const safeSteps = {
      'tomorrow-pigeon': ['先让需要用到的东西就位，挑一件就好。','有一件需要的东西已经就位。'],
      'perfection-polisher': ['只试做一个可以随时丢掉的草稿，先不打磨。','留下了一点草稿。'],
      'shame-ostrich': ['只在自己的草稿里留下一句想说的话。','草稿里有一句话，没有发给别人。'],
      'busy-hamster': ['挑出最重要的一件事，把能稍后处理的那件放一放。','选定了一件优先做的事。'],
      'anxiety-spinner': ['先在心里区分一件能控制的事和一件无法控制的事。','想好一件自己可以做的事。'],
      'review-hammer': ['先选一个随时能改回来的小尝试。','已经想好一个小尝试。'],
      'life-reboot-giant': ['把想改变的地方记进私人草稿，今天先不做重大决定。','留下一个想改变的细节。'],
    }
    if (safeSteps[monster.slug]) [firstStep, completionCriterion] = safeSteps[monster.slug]
  }
  if (!isCare && !alternative && level >= 2) {
    firstStep = '先在心里过一遍这一步就好。' + set[2][0]
    completionCriterion = '想到从哪里开始就好，不用真的做完。'
  }
  const why = {
    distracted: '刚才被打断了，先找回一个能接上的位置。',
    unclear: '只看下面这个具体动作，做到这里就停。',
    low_energy: '给现在的电量留些余地，做一点就好。',
    too_hard: '把这件事再缩小一点，做到这里就可以停。',
  }
  const rationale = isCare ? '先留一点空间给自己，接下来做不做由你决定。'
    : alternative ? '目标不变，我们换个更顺手的入口。'
    : why[reason] || (scene === 'submit' || monster?.slug === 'shame-ostrich' ? '这一步只留给自己看，你可以随时停在草稿里。'
      : slots.progress ? '前面的部分已经做过了，接着现在的进度走。'
      : monster?.excuseCrush || '先试一件看得见的小事，随时可以停。')
  return {
    id: 'TASK-' + Date.now() + '-' + Math.random().toString(36).slice(2,8),
    kind, title: isCare ? '先把电量接回来一点' : (alternative ? '换个入口：' : '先推进：') + target,
    rationale, firstStep, completionCriterion, durationSeconds: seconds,
    category: isCare ? 'care' : scene,
  }
}

module.exports = { sceneFor, makeTask, allowedDuration }
