const highRiskPattern = /永远醒不过来|自杀|自伤|轻生|结束(?:自己|我的|自己的)?生命|不想活|活不下去|去死|想死(?!你|他|她|它)|割腕|跳楼|上吊|服药自尽|伤害自己|没有活着的意义|活着没意思|彻底消失|不想再活|不如死了|活着没有意义|活着还有什么意义|想一了百了|彻底绝望|绝望到极点|看不到任何希望/

// Check before truncation or storage. Serialized turns contain escaped line breaks.
export const isHighRiskInput = (value: string) =>
  highRiskPattern.test(value.normalize('NFKC').replace(/\\[nrt]|[\s\u200b-\u200f\ufeff]/g, ''))

export const safetyMessage = {
  title: '我很在意你现在的安全',
  body: '听起来你正在承受很难熬的东西。现在先不要独自扛着，也不用继续做怪兽分析。请尽快联系一位你信任的人，让对方陪在你身边；如果你可能马上伤害自己，请立即联系当地紧急服务或前往最近的急诊。',
  action: '先给可信任的人发一句：我现在不太安全，能陪陪我吗？',
}
