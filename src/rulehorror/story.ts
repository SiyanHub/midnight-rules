import type { RouteDef, RouteId } from './types';

export const routeOrder: readonly RouteId[] = ['train', 'village', 'tower'];

export const routes: Readonly<Record<RouteId, RouteDef>> = {
  train: {
    id: 'train',
    index: '01',
    title: '末班车厢',
    subtitle: 'THE LAST CARRIAGE',
    hook: '零点之后，列车仍在接收乘客。',
    danger: '异常等级 · 乙',
    scene: 'train',
    rules: [
      '00:00 后，不要回应车外叫你名字的人。',
      '只坐奇数座位；如果编号开始变化，立刻闭眼。',
      '报站声响起三遍后，必须有人下车。',
    ],
    startNode: 'train-1',
    nodes: {
      'train-1': {
        id: 'train-1', route: 'train', chapter: '第一幕 · 同名者', title: '谁在叫你的名字',
        location: '环线 · 不存在的第九站', time: '00:00:17', scene: 'train',
        rules: [
          '00:00 后，不要回应车外叫你名字的人。',
          '只坐奇数座位；如果编号开始变化，立刻闭眼。',
          '报站声响起三遍后，必须有人下车。',
        ],
        lines: [
          { speaker: '广播', text: '欢迎乘坐零点国运特别列车。本次列车不设终点。' },
          { speaker: '广播', text: '请各位乘客保持安静。车外的人，不属于本次行程。' },
          { speaker: '车外', text: '……你还在里面吗？', glitch: true, hold: 1.2 },
          { speaker: '车外', text: '我知道你听见了。', glitch: true, hold: 1.4 },
        ],
        choices: [
          { id: 'silence', label: '低头沉默，握紧车票', detail: '不回答。让那句话自己腐烂在玻璃外。', tag: '稳妥',
            effect: { nation: 7, corruption: -3, ticker: '北境观测站：车厢信号恢复稳定。' }, target: { node: 'train-2' } },
          { id: 'answer', label: '回应：“我在。”', detail: '你确定，车外那个声音还是你认识的人。', tag: '异常',
            effect: { nation: -5, corruption: 20, flags: ['answered'], ticker: '沿海三城：监控画面中出现同一名乘客。' }, target: { node: 'train-2' } },
          { id: 'knock', label: '用手指敲三下玻璃', detail: '这是你小时候和父亲约定的暗号。', tag: '冒险',
            effect: { nation: 3, corruption: 9, memory: -8, flags: ['knocked'], ticker: '内陆隧道：检测到未知回波。' }, target: { node: 'train-2' } },
        ],
      },
      'train-2': {
        id: 'train-2', route: 'train', chapter: '第二幕 · 奇数座位', title: '编号正在变化',
        location: '车厢 · 7 号座位区', time: '00:01:42', scene: 'train',
        rules: [
          '只坐奇数座位。',
          '如果编号变化，不要盯着它看。',
          '坐下之后，无论听见谁叫你的名字，都不要起身。',
        ],
        lines: [
          { speaker: '提示', text: '座位编号发生重排。请在列车到站前，找到一个奇数座位。' },
          { speaker: '邻座', text: '你也是被选中的吗？', hold: 1.1 },
          { speaker: '广播', text: '提醒：偶数座位已停止供电。', glitch: true },
        ],
        minigame: 'odd-seat',
        choices: [
          { id: 'seven', label: '坐上 7 号座位', detail: '把车票压在掌心，假装自己只是一名普通乘客。', tag: '稳妥',
            effect: { nation: 9, corruption: -4, ticker: '全国电网：负荷下降 0.7%。' }, target: { node: 'train-3' } },
          { id: 'zero', label: '坐上刚刚出现的 0 号座位', detail: '那个位置昨天还不存在。', tag: '异常',
            effect: { nation: -8, corruption: 17, flags: ['zeroSeat'], ticker: '观测站：列车长度增加 200 米。' }, target: { node: 'train-3' } },
          { id: 'stand', label: '闭眼站到报站结束', detail: '不坐。至少规则还没有规定你必须坐下。', tag: '冒险',
            effect: { nation: 4, memory: -10, flags: ['keptEyesClosed'], ticker: '车站广播：发现一名未落座乘客。' }, target: { node: 'train-3' } },
        ],
      },
      'train-3': {
        id: 'train-3', route: 'train', chapter: '第三幕 · 必须有人下车', title: '第三遍报站',
        location: '车门 · 第九站', time: '00:03:03', scene: 'train',
        rules: [
          '报站声响起三遍后，必须有人下车。',
          '下车的人不能携带车票。',
          '如果没有人下车，列车将替你选择。',
        ],
        lines: [
          { speaker: '广播', text: '第九站。第九站。第九站。' },
          { speaker: '广播', text: '请一名乘客下车。', glitch: true, hold: 1.3 },
          { speaker: '车门', text: '门外没有站台。只有一片正在呼吸的雾。', hold: 1.4 },
        ],
        choices: [
          { id: 'self', label: '把车票放在地上，自己下车', detail: '你站出来。至少让列车按规则运行。', tag: '稳妥',
            effect: { nation: 15, corruption: -8, memory: -5, flags: ['sacrificed'], ticker: '全国直播：一名乘客主动离席。' }, target: { ending: 'train-sacrifice' } },
          { id: 'other', label: '指向抱孩子的女人', detail: '她的脸没有倒影。规则需要一个名字。', tag: '异常',
            effect: { nation: -12, corruption: 24, flags: ['accused'], ticker: '舆论观测：公众信任度剧烈波动。' }, target: { ending: 'train-criminal' } },
          { id: 'radio', label: '扯断车顶的广播线', detail: '如果报站永远不结束，就永远不会到站。', tag: '冒险',
            effect: { nation: 5, corruption: 12, memory: -12, flags: ['cutRadio'], ticker: '通信网络：出现 17 秒全局静默。' }, target: { ending: 'train-signal' }, requiresFlag: 'knocked', secret: true },
          { id: 'fourth', label: '闭上眼睛，等第四遍报站', detail: '你发现广播每次都在跳过同一个数字。', tag: '未知',
            effect: { nation: -6, corruption: 16, flags: ['fourthBell'], ticker: '时间校准：今日出现第 25 小时。' }, target: { ending: 'train-loop' } },
        ],
      },
    },
    endings: {
      'train-sacrifice': {
        id: 'train-sacrifice', route: 'train', code: 'T-01', title: '雾中的站台', subtitle: '你下车之后，列车第一次准点了。',
        tone: 'hope', scene: 'ending', finalTicker: '全国观测：末班车已离开异常区域。',
        poem: ['门外的雾没有形状，', '却在你脚下让出了一条路。', '你回头时，车厢里所有座位都空了。', '电子牌安静地亮着：谢谢乘坐。'],
      },
      'train-criminal': {
        id: 'train-criminal', route: 'train', code: 'T-02', title: '第五名乘客', subtitle: '规则没有被打破，只是换了一个名字。',
        tone: 'dark', scene: 'ending', finalTicker: '观测站：车厢人数仍为 5 人。',
        poem: ['女人抱着孩子走下雾里。', '车门关闭时，你听见她在笑。', '第二天，新闻里出现了一张寻人启事。', '照片上的人，长得和你一模一样。'],
      },
      'train-signal': {
        id: 'train-signal', route: 'train', code: 'T-03', title: '断线的车厢', subtitle: '你让全国一起失去了十七秒。',
        tone: 'uneasy', scene: 'control', finalTicker: '通信记录：第十七秒仍有人说话。',
        poem: ['广播线在你手里轻轻冒烟。', '世界安静下来，像一口很深的井。', '你终于听见车厢背后真正的报站声。', '它说：下一站，是你醒来的时候。'],
      },
      'train-loop': {
        id: 'train-loop', route: 'train', code: 'T-04', title: '第四遍报站', subtitle: '列车没有终点，只有循环播放的提醒。',
        tone: 'dark', scene: 'train', finalTicker: '运行图：环线新增第 0 站。',
        poem: ['第四遍报站响起时，所有窗户都变成了镜子。', '镜子里的人没有闭眼。', '他替你站起身，走向车门。', '而你终于坐下了。'],
      },
    },
  },

  village: {
    id: 'village',
    index: '02',
    title: '红榜村',
    subtitle: 'THE VILLAGE OF NAMES',
    hook: '天亮之前，红榜上的名字不能消失。',
    danger: '异常等级 · 甲',
    scene: 'village',
    rules: [
      '天黑后，红榜上的名字不能消失。',
      '每天必须交出一段记忆。',
      '听见自己的名字，立刻用红布盖住镜子。',
    ],
    startNode: 'village-1',
    nodes: {
      'village-1': {
        id: 'village-1', route: 'village', chapter: '第一幕 · 红榜', title: '正在消失的名字',
        location: '村口 · 祭祀坪', time: '23:59:51', scene: 'redlist',
        rules: [
          '天黑后，红榜上的名字不能消失。',
          '每天必须交出一段记忆。',
          '听见自己的名字，立刻用红布盖住镜子。',
        ],
        lines: [
          { speaker: '广播', text: '红榜村试炼开始。请维持名单完整。' },
          { speaker: '老者', text: '名字没了，人还在。名字回来了，人就未必了。', hold: 1.5 },
          { speaker: '红榜', text: '你的名字正在渗色。', glitch: true, hold: 1.2 },
        ],
        minigame: 'trace-seal',
        choices: [
          { id: 'keep', label: '把自己的名字补完整', detail: '最后一笔落下时，你想起了小时候的乳名。', tag: '稳妥',
            effect: { nation: 8, memory: -14, flags: ['nameKept'], ticker: '民俗观测：红榜完整度回升。' }, target: { node: 'village-2' } },
          { id: 'erase', label: '划掉最下面的陌生名字', detail: '他的墨迹最浅，也许早就没人记得了。', tag: '异常',
            effect: { nation: -7, corruption: 19, flags: ['erasedName'], ticker: '人口核查：红榜村少了一户人家。' }, target: { node: 'village-2' } },
          { id: 'turn', label: '把整张红榜翻到背面', detail: '背面刻着一行小字：名单并不属于村子。', tag: '冒险',
            effect: { nation: 5, corruption: 6, memory: -6, flags: ['turnedBoard'], ticker: '考古队：发现一层被覆盖的旧榜。' }, target: { node: 'village-2' } },
        ],
      },
      'village-2': {
        id: 'village-2', route: 'village', chapter: '第二幕 · 记忆税', title: '你愿意留下什么',
        location: '祠堂 · 天平前', time: '00:02:18', scene: 'village',
        rules: [
          '每天必须交出一段记忆。',
          '被交出的记忆不会消失，只会属于别人。',
          '不要用真名交换。',
        ],
        lines: [
          { speaker: '广播', text: '请缴纳今日记忆税。' },
          { speaker: '天平', text: '一段记忆，换一次天亮。', hold: 1.3 },
          { speaker: '母亲的声音', text: '你小时候最爱吃我做的糖蒸蛋。', glitch: true, hold: 1.5 },
        ],
        choices: [
          { id: 'childhood', label: '交出整个童年', detail: '你记得很多人，却再也想不起他们的脸。', tag: '稳妥',
            effect: { nation: 10, memory: -27, flags: ['lostChildhood'], ticker: '公共图书馆：三千本日记同时空白。' }, target: { node: 'village-3' } },
          { id: 'mother', label: '交出母亲的声音', detail: '以后她打来电话，你只能听见很轻的呼吸。', tag: '冒险',
            effect: { nation: 6, memory: -32, flags: ['lostMotherVoice'], ticker: '家庭通信：出现大量无法识别的语音。' }, target: { node: 'village-3' } },
          { id: 'trueName', label: '交出你的真名', detail: '天平另一端，传来了你的声音。', tag: '异常',
            effect: { nation: -10, corruption: 22, flags: ['lostName'], ticker: '身份系统：一名用户从所有记录中消失。' }, target: { node: 'village-3' } },
        ],
      },
      'village-3': {
        id: 'village-3', route: 'village', chapter: '第三幕 · 镜中人', title: '不要回答',
        location: '老宅 · 穿衣镜前', time: '00:04:44', scene: 'mirror',
        rules: [
          '听见自己的名字，立刻用红布盖住镜子。',
          '镜中人说话时，不要看它的嘴。',
          '如果它笑了，说明你们已经交换了名字。',
        ],
        lines: [
          { speaker: '镜中', text: '你终于回来了。', hold: 1.4 },
          { speaker: '镜中', text: '把我交出去的那段记忆，还给我。', glitch: true, hold: 1.6 },
          { speaker: '广播', text: '距离天亮，还有十七秒。', hold: 1.1 },
        ],
        minigame: 'cover-mirror',
        choices: [
          { id: 'cover', label: '用红布盖住镜子，保持沉默', detail: '规则说不要回答。你决定相信规则。', tag: '稳妥',
            effect: { nation: 12, corruption: -8, ticker: '全国观测：红榜村恢复日出。' }, target: { ending: 'village-silence' } },
          { id: 'reply', label: '回答：“我回来了。”', detail: '镜中人等的就是这一句。', tag: '异常',
            effect: { nation: -8, corruption: 23, flags: ['repliedMirror'], ticker: '村口监控：出现两名相同的你。' }, target: { ending: 'village-return' } },
          { id: 'smash', label: '砸碎镜子', detail: '碎片里没有你的倒影，只有一张红榜。', tag: '冒险',
            effect: { nation: 2, corruption: 15, memory: -10, flags: ['smashedMirror'], ticker: '异常扩散：镜面反射出现延迟。' }, target: { ending: 'village-redlist' } },
          { id: 'blind', label: '用红布蒙住眼睛，走出村子', detail: '你终于看懂了红榜背面的那句话。', tag: '未知',
            effect: { nation: 14, corruption: -4, memory: -5, flags: ['leftBlind'], ticker: '边界巡林员：发现一名赤脚旅人。' }, target: { ending: 'village-walk' }, requiresFlag: 'turnedBoard', secret: true },
        ],
      },
    },
    endings: {
      'village-silence': {
        id: 'village-silence', route: 'village', code: 'V-01', title: '无名之晨', subtitle: '你失去了很多，但天亮的时候，你还是你。',
        tone: 'hope', scene: 'ending', finalTicker: '全国观测：红榜村坐标消失。',
        poem: ['第一缕阳光落在红布上。', '你掀开它时，镜子里只剩你自己。', '村口的名单没有你的名字。', '可你记得，自己是怎么走出来的。'],
      },
      'village-return': {
        id: 'village-return', route: 'village', code: 'V-02', title: '镜中归来', subtitle: '村民欢迎你回家。他们从来没有见过你。',
        tone: 'uneasy', scene: 'mirror', finalTicker: '红榜更新：新增名字 1 个。',
        poem: ['镜中人替你走出老宅。', '村民们端着热汤围上来。', '你被安排在一个靠窗的位置。', '窗外，另一个你正在拼命敲门。'],
      },
      'village-redlist': {
        id: 'village-redlist', route: 'village', code: 'V-03', title: '红榜之主', subtitle: '你砸碎了镜子，也砸碎了名单最后的封印。',
        tone: 'dark', scene: 'redlist', finalTicker: '异常扩散：全国红榜同步率 100%。',
        poem: ['每一片碎片里都写着一个名字。', '你伸手去拿，它们就钻进你的掌心。', '天亮时，你站在村口，成了新的红榜。', '风一吹，整个国家都在轻轻作响。'],
      },
      'village-walk': {
        id: 'village-walk', route: 'village', code: 'V-04', title: '名单之外', subtitle: '原来红榜保护的，从来不是村子。',
        tone: 'hope', scene: 'ending', finalTicker: '边界之外：检测到未被记录的日出。',
        poem: ['你蒙着眼，走过第七条田埂。', '脚下的路没有回声。', '解开红布时，你站在一片陌生的海边。', '名单在你身后燃烧，像一场很小的日出。'],
      },
    },
  },

  tower: {
    id: 'tower',
    index: '03',
    title: '十三楼',
    subtitle: 'THE THIRTEENTH FLOOR',
    hook: '电梯里只有四个人。其中一个是你的倒影。',
    danger: '异常等级 · 甲+',
    scene: 'tower',
    rules: [
      '电梯里不能超过四个人。',
      '如果楼层出现 13，按下所有按钮。',
      '穿红鞋的人问话时，不要看他的脸。',
    ],
    startNode: 'tower-1',
    nodes: {
      'tower-1': {
        id: 'tower-1', route: 'tower', chapter: '第一幕 · 人数', title: '多出来的那个人',
        location: '政务大厦 · 3 号电梯', time: '00:00:09', scene: 'tower',
        rules: [
          '电梯里不能超过四个人。',
          '如果楼层出现 13，按下所有按钮。',
          '穿红鞋的人问话时，不要看他的脸。',
        ],
        lines: [
          { speaker: '广播', text: '请确认电梯内人数。' },
          { speaker: '红鞋', text: '一、二、三、四。', hold: 1.2 },
          { speaker: '红鞋', text: '你背后还有一个人。', glitch: true, hold: 1.5 },
        ],
        choices: [
          { id: 'reflection', label: '相信玻璃里的倒影', detail: '倒影没有动。你也没有动。', tag: '稳妥',
            effect: { nation: 9, corruption: -4, flags: ['trustedReflection'], ticker: '建筑监测：电梯人数恢复为 4。' }, target: { node: 'tower-2' } },
          { id: 'shoes', label: '看向红鞋者的脸', detail: '他没有脸，只有一块正在播放的屏幕。', tag: '异常',
            effect: { nation: -7, corruption: 20, flags: ['lookedAtShoes'], ticker: '城市大屏：同时播放你的脸。' }, target: { node: 'tower-2' } },
          { id: 'silent', label: '闭上眼，默数到四', detail: '你数到第四个人时，电梯里响起了第五次呼吸。', tag: '冒险',
            effect: { nation: 3, memory: -9, flags: ['countedFour'], ticker: '声学监测：电梯内多出一段呼吸。' }, target: { node: 'tower-2' } },
        ],
      },
      'tower-2': {
        id: 'tower-2', route: 'tower', chapter: '第二幕 · 十三楼', title: '不存在的楼层',
        location: '电梯 · 12F → 13F', time: '00:02:37', scene: 'tower',
        rules: [
          '如果楼层出现 13，按下所有按钮。',
          '不要松开按钮，直到楼层数字恢复。',
          '如果听见有人在外面按门，不要开门。',
        ],
        lines: [
          { speaker: '电梯', text: '十二。', hold: 0.8 },
          { speaker: '电梯', text: '十三。', glitch: true, hold: 1.2 },
          { speaker: '广播', text: '请按下所有按钮。', hold: 1.0 },
        ],
        minigame: 'all-buttons',
        choices: [
          { id: 'all', label: '按下所有按钮，保持闭合', detail: '你的手指很稳，像在完成一件早就练过的事。', tag: '稳妥',
            effect: { nation: 12, corruption: -6, ticker: '城市运行：异常楼层已隔离。' }, target: { node: 'tower-3' } },
          { id: 'thirteen', label: '只按 13 楼', detail: '你想知道那一层到底有什么。', tag: '异常',
            effect: { nation: -9, corruption: 18, flags: ['pressedThirteen'], ticker: '建筑结构：地下出现第十三层。' }, target: { node: 'tower-3' } },
          { id: 'panel', label: '掰断控制面板', detail: '按钮后面不是电线，是一截指骨。', tag: '冒险',
            effect: { nation: 4, corruption: 11, memory: -14, flags: ['brokePanel'], ticker: '设备异常：电梯脱离城市运行图。' }, target: { node: 'tower-3' } },
        ],
      },
      'tower-3': {
        id: 'tower-3', route: 'tower', chapter: '第三幕 · 红鞋', title: '谁愿意替我上去',
        location: '电梯 · 未知楼层', time: '00:05:12', scene: 'tower',
        rules: [
          '穿红鞋的人问话时，不要看他的脸。',
          '如果他要你代替他，先问清目的地。',
          '电梯门打开后，不要第一个走出去。',
        ],
        lines: [
          { speaker: '红鞋', text: '你按了所有按钮。', hold: 1.2 },
          { speaker: '红鞋', text: '所以你可以替我上去了。', glitch: true, hold: 1.5 },
          { speaker: '电梯', text: '门开了。', hold: 1.0 },
        ],
        choices: [
          { id: 'replace', label: '走进红光里，代替他', detail: '你想知道最高处到底藏着什么。', tag: '冒险',
            effect: { nation: 14, corruption: -10, memory: -18, flags: ['replacedShoes'], ticker: '城市天际线：最高处亮起一盏灯。' }, target: { ending: 'tower-substitute' } },
          { id: 'hold', label: '抓住红鞋者的手', detail: '他的手腕冷得像一截地铁扶手。', tag: '稳妥',
            effect: { nation: 8, corruption: 6, memory: -6, flags: ['heldShoes'], ticker: '建筑监测：电梯内出现两名乘客。' }, target: { ending: 'tower-anchor' } },
          { id: 'leave', label: '绕过他，走出电梯', detail: '门外的走廊没有尽头，也没有窗户。', tag: '未知',
            effect: { nation: 2, corruption: 10, memory: -8, flags: ['leftElevator'], ticker: '楼层导航：你的位置无法显示。' }, target: { ending: 'tower-outside' } },
          { id: 'basement', label: '按下 B1，回到地面', detail: '你终于明白，这座大楼一直在往下盖。', tag: '异常',
            effect: { nation: 11, corruption: -3, memory: -10, flags: ['returnedB1'], ticker: '地铁系统：B1 站重新接入运营。' }, target: { ending: 'tower-basement' }, requiresFlag: 'brokePanel', secret: true },
        ],
      },
    },
    endings: {
      'tower-substitute': {
        id: 'tower-substitute', route: 'tower', code: 'B-01', title: '最高处的灯', subtitle: '你终于成了那个不用低头的人。',
        tone: 'uneasy', scene: 'ending', finalTicker: '城市观测：最高楼层新增居住者。',
        poem: ['红光熄灭后，你站在楼顶。', '整座城市像一块安静的电路板。', '你看见电梯里的四个人同时抬头。', '他们举起手机，为你拍下了这张照片。'],
      },
      'tower-anchor': {
        id: 'tower-anchor', route: 'tower', code: 'B-02', title: '两个人', subtitle: '电梯终于下降，但人数没有再变。',
        tone: 'quiet', scene: 'ending', finalTicker: '电梯日志：载客 2 人，目的地 B1。',
        poem: ['你抓着他的手，直到楼层重新变成数字。', '门打开时，门外是清晨的街道。', '他想往光里走，却被你拉了回来。', '你们并肩站着，像两个刚下夜班的人。'],
      },
      'tower-outside': {
        id: 'tower-outside', route: 'tower', code: 'B-03', title: '没有尽头的走廊', subtitle: '你离开了电梯，却再也没有离开这一层。',
        tone: 'dark', scene: 'tower', finalTicker: '楼宇导航：13F 常住人口 +1。',
        poem: ['你走过一扇又一扇相同的门。', '每一扇后面都在播放你的生活。', '最后你停下来，听见身后电梯门打开。', '一个穿红鞋的人问你：要上去吗？'],
      },
      'tower-basement': {
        id: 'tower-basement', route: 'tower', code: 'B-04', title: '向下建造', subtitle: '地面之下，还有另一座城市。',
        tone: 'hope', scene: 'ending', finalTicker: '地铁网络：隐藏线路 B1 已开放。',
        poem: ['电梯一路向下，穿过大楼的地基。', '门打开时，你看见一条从未运营过的地铁。', '站台上的人抬起头，叫出了你的名字。', '这一次，你记得自己是谁。'],
      },
    },
  },
};

export function getRoute(id: RouteId): RouteDef {
  return routes[id];
}

export function getEnding(route: RouteId, endingId: string) {
  return routes[route].endings[endingId];
}
