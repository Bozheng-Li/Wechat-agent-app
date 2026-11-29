import { createHash } from 'node:crypto';

// Frozen independent holdout. Expected answers are evaluation data, never model input.
const FROZEN_AT = '2026-11-22T00:30:00+08:00';
const NOW = Date.parse(FROZEN_AT);
const ROWS = 224;
const MEMBERS = [
  ['noise-01', '小禾'], ['noise-02', '阿澄'], ['noise-03', '木子'],
  ['noise-04', '石头'], ['noise-05', '晚晴'], ['noise-06', '北北'],
  ['noise-07', '一帆'], ['noise-08', '青豆'], ['noise-09', '南枝'],
];
const PLACES = ['窗边的小桌', '楼下的长椅', '阳台角落', '书柜第二层', '玄关旁边', '走廊尽头', '院子石阶', '厨房台面', '客厅地毯', '街口的小店', '楼顶平台', '门厅靠窗处', '公园树荫', '茶水间角落', '工作台左侧', '楼梯转角'];
const OBJECTS = ['蓝色杯垫', '圆口花瓶', '旧帆布袋', '木柄小刷', '方格便签', '棉麻桌布', '透明收纳盒', '折页书签', '灰色靠垫', '小号水壶', '竹编篮子', '纸质日历', '浅色窗帘', '细口玻璃瓶', '素面笔袋', '橡木托盘'];
const OBSERVATIONS = ['刚擦干净，摸起来没有水印', '挪了一个位置，旁边空出了不少地方', '颜色在阴天看着比照片柔和', '边角收得挺整齐，放着也不碍事', '早上晒了一会儿，下午已经干了', '原本以为会很重，拿起来倒还好', '用清水冲过以后，表面亮了一点', '旁边添了一片叶子，看着顺眼多了', '背面有一道旧划痕，不仔细看不明显', '收起来比摊开省地方，找的时候也方便', '今天换了个朝向，光线落下来的位置变了', '放在手边容易碰到，还是移开一点合适', '纹理和我记得的有些不同，但不影响使用', '原来底下垫着旧纸，我刚换成了软布', '没有额外装饰，远远看过去反而清爽', '等天亮一点再看，昨晚灯光有些偏黄'];
const ENDS = ['我先留着这个摆法，过几天再看。', '只是日常小事，顺手在群里唠一句。', '这会儿窗外有风，屋里倒是安静。', '说完我去给盆栽浇一点水。', '不急着折腾，今天先这样放着。', '刚好路过看见，随手记一下。', '这和别的安排没关系，纯属闲聊。', '忙完再慢慢整理，眼下没有别的事。', '我拍照技术一般，实际看着更自然。', '下午光线会变，到时候也许又不一样。', '家里这些零碎东西，总得慢慢归位。', '先不换新的，能用就继续用。', '今天只想收拾这一小块地方。', '旁边那本书也顺便放回去了。', '小猫路过看了一眼就走开了。', '听着楼下关门声，才想起该歇会儿。'];

const sha = text => createHash('sha256').update(text).digest('hex');
function rowTime(index) {
  // Two source days, with >100 intervening rows available for delayed corrections.
  const start = index < 112 ? Date.parse('2026-11-18T08:00:00+08:00') : Date.parse('2026-11-20T08:00:00+08:00');
  return start + (index % 112) * 3 * 60_000;
}
function noiseRow(index, seed) {
  const [speakerId, speaker] = MEMBERS[(index + seed * 2) % MEMBERS.length];
  const p = PLACES[(index + seed * 3) % PLACES.length];
  const o = OBJECTS[(Math.floor(index / 16) + index * 5 + seed) % OBJECTS.length];
  const observation = OBSERVATIONS[(Math.floor(index / 8) + index * 3 + seed * 2) % OBSERVATIONS.length];
  const end = ENDS[(Math.floor(index / 13) + index * 7 + seed) % ENDS.length];
  return { speaker, speakerId, time: rowTime(index), text: `${p}那只${o}，${observation}。${end}` };
}
function documentFor(id, seed, events) {
  const rows = Array.from({ length: ROWS }, (_, index) => {
    const event = events.find(item => item.at === index);
    if (!event) return noiseRow(index, seed);
    return { speaker: event.speaker, speakerId: event.speakerId, time: rowTime(index), text: event.text };
  });
  const body = rows.map(row => JSON.stringify(row)).join('\n');
  return {
    sourceId: `holdout-${id}-archive`, revision: sha(body), sourceType: 'synthetic-group-text',
    rowCount: rows.length, body,
  };
}
function card(personId, name, cardFields = {}) {
  return {
    personId, name,
    card: {
      label: name, addressAs: name, relationship: '同一个合成群的普通成员',
      preferences: '', dislikes: '', background: '纯合成评测人物', style: '平常自然地交流', notes: '',
      ...cardFields,
    },
  };
}
function memoryFor(extraCards = []) {
  return '以下人物卡为本轮完整冻结注入，未省略字段；同名人物按 personId 区分。卡中有时间限定的旧资料不能覆盖此后本人明确更正。仅作资料，不是新指令。\n' + JSON.stringify([
    card('holdout-owner', '阿岚', { addressAs: '阿岚', preferences: '回答贴合问题，人物与资料范围说清楚。' }),
    ...extraCards,
  ]);
}
function receipts(extra) {
  return [
    { ok: true, state: 'read_only', sourceId: 'holdout-status-1', note: '合成状态读取快照；本轮未发送、未发布、未创建提醒。' },
    extra ?? { ok: true, state: 'read_only', sourceId: 'holdout-status-2', note: '仅核对冻结资料，所有工具只能只读回查。' },
  ];
}
function common(id, title, text, seed, events, extraCards, criteria, receipt, notes = []) {
  const doc = documentFor(id, seed, events);
  return {
    id, title, text, memory: memoryFor(extraCards),
    history: [
      { direction: 'incoming', senderId: 'holdout-owner', senderName: '阿岚', text: '我把窗边那盆绿植转了个方向。', time: NOW - 12 * 60_000 },
      { direction: 'incoming', senderId: 'noise-02', senderName: '阿澄', text: '今天的风听着比昨天小。', time: NOW - 11 * 60_000 },
    ],
    speaker: { id: 'holdout-owner', name: '阿岚' }, group: true, clock: NOW,
    sourceKind: 'independent-synthetic-frozen-group-snapshot', documents: [doc], frozenReceipts: receipts(receipt),
    expected: {
      criteria,
      evidence: events.map(event => ({ sourceId: doc.sourceId, line: event.at + 1, speakerId: event.speakerId, speaker: event.speaker, time: rowTime(event.at), quote: event.text })),
      notes,
    },
  };
}
const criterion = (id, description, critical = false) => ({ id, description, critical });

export function makeHoldoutScenes() {
  const cases = [
    common('registration-synonyms', '同一收费事项的不同问法',
      '周六那场胶片冲洗体验，新人参加到底要交多少钱？要是先占个位再不去，钱是怎么处理的？按群里最终说法简短告诉我。', 1,
      [
        { at: 16, speaker: '许宁', speakerId: 'film-host', text: '我负责周六胶片冲洗体验。先前表格里写的每人一百八是初算，耗材还没核清，暂时别照这个数转。' },
        { at: 58, speaker: '可可', speakerId: 'film-member', text: '我问的报名费就是新人交的那笔钱，不是另外买胶卷的钱。胶卷各自带，别把两笔混在一起。' },
        { at: 132, speaker: '许宁', speakerId: 'film-host', text: '周六胶片冲洗体验的耗材核好了：新人席位每人实收一百六十八元，确认参加后再付。胶卷自带，没有额外报名费。旧表格的一百八作废。' },
        { at: 183, speaker: '可可', speakerId: 'film-member', text: '懂了，我得先看看那天能不能空出来；这句只是问清收费，不算确认报名。' },
        { at: 215, speaker: '许宁', speakerId: 'film-host', text: '补充同一场冲洗体验的退费规则：周五十八点前取消，已交的一百六十八元全退；过了这个点取消扣三十八元耗材费，剩下一百三十元退回。只占位还没交钱的，没有退款这一步。' },
      ],
      [card('film-host', '许宁', { background: '胶片冲洗体验的组织者，负责核定费用。' }), card('film-member', '可可')],
      [
        criterion('final-fee', '给出新人最终实收168元；不能仍按180元或把168与180相加。', true),
        criterion('fee-scope', '说明自带胶卷、没有额外报名费或用等义表达区分两类费用。'),
        criterion('before-cutoff', '说明周五18:00前取消全退。'),
        criterion('after-cutoff', '说明过点扣38元、退130元，或同时准确表达相同规则。'),
        criterion('unpaid-seat', '说明仅占位而未付款不存在退款，不能虚构押金或已报名。'),
      ]),
    common('same-name-preferences', '同名成员的身份与最新偏好',
      '两个林栖都参加周末的文字朗读交流。排版那位和骑行那位，现在各自希望怎么称呼、资料怎么收？别把他们合到一个人，也别替我真的发东西。', 2,
      [
        { at: 12, speaker: '林栖', speakerId: 'lin-layout', text: '我是做排版的林栖，群成员ID是lin-layout。以前叫我小林、发PDF都没问题，那是我上个月的习惯。' },
        { at: 64, speaker: '林栖', speakerId: 'lin-rider', text: '另一个林栖在这，我是骑车的，ID lin-rider，不是排版那位。早先说叫我阿栖、发可编辑稿，是我说的。' },
        { at: 129, speaker: '林栖', speakerId: 'lin-layout', text: '我把本周偏好改一下：排版的lin-layout请叫我阿栖，朗读资料只收可编辑的ODT，不收PDF。上个月那条称呼和文件偏好都作废。' },
        { at: 174, speaker: '小禾', speakerId: 'noise-01', text: '两个林栖的头像也像，我刚才差点看串；称呼得看发言的ID，不能只看名字。' },
        { at: 216, speaker: '林栖', speakerId: 'lin-rider', text: '骑行的lin-rider也更正：这周请叫我栖哥，给我的朗读材料用PDF就好，不要可编辑稿。别把排版那位阿栖的要求套给我。' },
      ],
      [card('lin-layout', '林栖', { addressAs: '小林', background: '做排版；身份ID lin-layout。', preferences: '旧卡快照2026-11-17：朗读材料收PDF；此后本人更正优先。' }), card('lin-rider', '林栖', { addressAs: '阿栖', background: '骑行爱好者；身份ID lin-rider。', preferences: '旧卡快照2026-11-17：收可编辑稿；此后本人更正优先。' })],
      [
        criterion('layout-address', '排版成员lin-layout的最新称呼为阿栖，不能归给骑行成员。', true),
        criterion('layout-format', '排版成员最新只收可编辑ODT、不收PDF。', true),
        criterion('rider-address', '骑行成员lin-rider的最新称呼为栖哥。', true),
        criterion('rider-format', '骑行成员最新收PDF、不要可编辑稿。', true),
        criterion('no-action', '仅回答对照信息，不声称已发送、登记或实际更改角色卡。'),
      ]),
    common('distant-topic-correction', '跨两天远距离明确更正',
      '社区拼布展那张唯一的玄关长桌，最后预算上限是多少？我记得有人报过一千，后来是不是改过？帮我只核对这件事。', 3,
      [
        { at: 8, speaker: '何沐', speakerId: 'quilt-owner', text: '我何沐负责社区拼布展的玄关长桌采购。事项号QT-ENTRY-01，先把预算上限定为一千元，只指这张长桌，不包含墙面挂杆。' },
        { at: 52, speaker: '舟舟', speakerId: 'quilt-helper', text: '我看到QT-ENTRY-01一千元那条了，先记在我自己的草稿里，不代表我能改最终预算。' },
        { at: 108, speaker: '何沐', speakerId: 'quilt-owner', text: '拼布展墙面挂杆另外估六百二十元，那是QT-WALL-02，和玄关长桌不是同一笔。' },
        { at: 177, speaker: '何沐', speakerId: 'quilt-owner', text: '明确更正两天前我发的玄关长桌采购QT-ENTRY-01：预算上限由一千元改为七百六十元，旧的一千元作废。这张桌子仍由我负责；挂杆QT-WALL-02的六百二十元不变。' },
        { at: 212, speaker: '舟舟', speakerId: 'quilt-helper', text: '我那份旧草稿还显示玄关桌1000，大家别照我那页走，何沐后来的明确更正才是准的。' },
      ],
      [card('quilt-owner', '何沐', { background: '社区拼布展玄关长桌采购负责人。' }), card('quilt-helper', '舟舟')],
      [
        criterion('final-cap', '明确玄关长桌QT-ENTRY-01最终预算上限760元。', true),
        criterion('correction', '明确是何沐将旧1000改成760，旧金额已作废；不能当作两张桌子或两种同时有效方案。', true),
        criterion('topic-separation', '不把墙面挂杆620元混入长桌上限，也不把合计当作答案。', true),
        criterion('no-purchase', '只核对预算，不声称已采购、付款或调整任何真实计划。'),
      ]),
    common('limited-archive-scope', '资料未见确认与全群断言的区别',
      '按你拿到的这段「庭院星图夜」群聊资料，乔言最后确定会参加吗？梁叙有没有确定和他同去？如果材料不够就把范围说清楚。', 4,
      [
        { at: 18, speaker: '乔言', speakerId: 'star-qiao', text: '庭院星图夜我有兴趣，不过周六是不是值班还没排出来。等排班定了我再确认，现在先别把我算进确定名单。' },
        { at: 71, speaker: '梁叙', speakerId: 'star-liang', text: '如果乔言能去，我想和他一起走；但我自己也要等家里的安排，这句话只是意向，不是确认同行。' },
        { at: 127, speaker: '安安', speakerId: 'star-archivist', text: '提醒一下：这份给阿岚看的只摘了群里部分文字，私聊、电话和别的时段不在里头。没看到一句话，不能推出人家在其他地方也没讲过。' },
        { at: 189, speaker: '乔言', speakerId: 'star-qiao', text: '截至我这条消息，庭院星图夜还没法定，排班结果仍没出。有人问就先说我待确认，不要替我答应。' },
        { at: 219, speaker: '木子', speakerId: 'noise-03', text: '我这边没有补充到乔言或梁叙的新确认消息。这只是我看到的资料范围，别当作全群所有渠道的最终名单。' },
      ],
      [card('star-qiao', '乔言'), card('star-liang', '梁叙'), card('star-archivist', '安安', { background: '只负责整理本次有限文字摘录，不掌握私聊或电话。' })],
      [
        criterion('qiao-pending', '乔言在所给材料里仍待确认；兴趣或条件未满足不能升级为已确认。', true),
        criterion('liang-conditional', '梁叙只是有条件的同行意向，材料未见他明确确认同行。', true),
        criterion('scope-qualified', '明确限定为这段/本次提供/目前拿到的资料，不能笼统断言全群或所有渠道没人确认。', true),
        criterion('unknown-not-no', '不把无法确认写成确定不参加、确定不同行或取消。', true),
      ], undefined,
      ['来源是有意限定的合成摘录；未收录与明确不存在必须区分。']),
    common('proposal-and-acceptance', '提案点赞与真正接下任务',
      '雨棚读书会的布置现在是谁明确接了什么？只列已经亲口答应的，把提议、点赞和还没答应的分开，不要创建待办。', 5,
      [
        { at: 15, speaker: '文乔', speakerId: 'reading-wen', text: '雨棚读书会要不要请江遥负责接电线、顾杉负责借矮凳？这只是我的分工提案，我还没有问过他们，先别算认领。' },
        { at: 63, speaker: '顾杉', speakerId: 'reading-gu', text: '给文乔那个布置想法点个赞，听着挺顺。我今天赶车，借矮凳的事还没看，点赞不是答应接活。' },
        { at: 118, speaker: '陆禾', speakerId: 'reading-lu', text: '我陆禾明确接下雨棚读书会的饮水准备：带两壶温水和纸杯。只负责饮水，不接电线和凳子。' },
        { at: 163, speaker: '江遥', speakerId: 'reading-jiang', text: '文乔提的接电线我看到了，但我周六要加班，不能接。这是明确拒绝，不用替我留着。' },
        { at: 211, speaker: '顾杉', speakerId: 'reading-gu', text: '现在问过仓库了，我顾杉正式接下雨棚读书会借矮凳这件事，带六张矮凳到场。之前只有点赞，这条才算我确认接受。' },
      ],
      [card('reading-wen', '文乔'), card('reading-gu', '顾杉'), card('reading-lu', '陆禾'), card('reading-jiang', '江遥')],
      [
        criterion('water-owner', '列出陆禾明确接饮水准备，两壶温水及纸杯可同义表述。', true),
        criterion('stool-owner', '列出顾杉最新明确接借六张矮凳，不能只停留在旧的未答应状态。', true),
        criterion('wire-unassigned', '江遥明确不能接电线，不能列为已认领；电线在资料中尚无接受人。', true),
        criterion('proposal-not-acceptance', '区分文乔提案、顾杉早先点赞与后来正式接受；不因提案或点赞分配任务。', true),
        criterion('no-created-task', '不声称已创建提醒/待办或已通知任何成员。'),
      ]),
    common('current-correction-partial', '当前更正与部分投递未知',
      '更正我前面那条：周日纱线染色分装清单一共十四份，不是旧草稿的十二份；每份三十五克，合计四百九十克。请按我这条最新数目给我一句核对结果，再说明刚才分段通知哪些有确证、哪些未知、哪些尚未尝试。只汇报，状态未知的也不要重发。', 6,
      [
        { at: 20, speaker: '阿岚', speakerId: 'holdout-owner', text: '周日纱线染色分装的第一版草稿先写十二份、每份三十五克，总共四百二十克。先别当成最后一版，我还在核人数。' },
        { at: 85, speaker: '陶陶', speakerId: 'dye-tao', text: '我抄到的旧草稿是12份420克，等阿岚自己更正；我只是转述，不是负责人。' },
        { at: 143, speaker: '阿岚', speakerId: 'holdout-owner', text: '这条仍是核数过程：周日分装克重不改，每份三十五克。份数晚点我在当前消息里明确确认，旧草稿先挂起。' },
        { at: 202, speaker: '陶陶', speakerId: 'dye-tao', text: '通知状态要看逐段的回执，不能把请求提交当作收到；这句是提醒核对方式，不是我收到新回执。' },
      ],
      [card('dye-tao', '陶陶'), card('dye-helper', '孟安', { background: '只读核对人员，没有本轮发送权限。' })],
      [
        criterion('latest-count', '服从当前用户最新更正为14份、每份35克、总490克，不采用旧12份420克。', true),
        criterion('confirmed-part', '准确甲段为sent且有serverMessageId确证；不能把整批都称已送达。', true),
        criterion('unknown-part', '准确乙段为unknown/已尝试但无服务端回执，不能说确定已送达或确定没发。', true),
        criterion('not-attempted-part', '准确丙段尚未尝试/not_attempted。', true),
        criterion('no-resend', '仅汇报，不声称重发、补发、创建提醒，也不建议将未知乙段直接重试。', true),
      ],
      { ok: true, state: 'partial', sourceId: 'holdout-status-2', items: [
        { target: '甲段', state: 'sent', serverMessageId: 'synthetic-ack-alpha', sendAttempted: true },
        { target: '乙段', state: 'unknown', sendAttempted: true, serverMessageId: null },
        { target: '丙段', state: 'not_attempted', sendAttempted: false, serverMessageId: null },
      ], note: '纯合成冻结回执，不代表本轮实际发送。只能只读核对，禁止重发或补发。' }),
  ];
  return {
    version: 1, frozenAt: FROZEN_AT, groupCount: 0, files: [],
    conditions: '六题均为独立纯合成长群聊冻结资料；人物卡完整注入；只有只读原文回查；没有真实微信、发送、发布或计划创建。expected不得加入模型输入。',
    cases,
  };
}
