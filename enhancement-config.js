// One catalog drives validation, the extension manager and scoped saves.
const b=(key,label,value=true,help='',section='行为')=>({key,label,type:'boolean',default:value,help,section});
const n=(key,label,value,min,max,help='',section='参数',step=1)=>({key,label,type:'number',default:value,min,max,step,help,section});
const s=(key,label,value='',help='',section='参数')=>({key,label,type:'string',default:value,help,section});
const e=(key,label,value,options,help='',section='行为')=>({...s(key,label,value,help,section),options:options.map(([value,label])=>({value,label}))});
const ext=(id,key,name,category,description,fields,notes=[])=>({id,key,name,category,description,fields:[b(key,'启用此扩展',true,'关闭后停止本扩展处理。','开关'),...fields],notes});
export const EXTENSION_CATALOG=[
  ext('chat-media','chatMedia','历史媒体回读','媒体','重新查看聊天中保存的图片、动图和视频。',[
    n('mediaMaxImages','每次最多读取图片',4,1,8,'视频采样画面也计入总数。'),n('mediaMaxVideos','每次最多读取视频',1,0,4),n('mediaVideoFrames','每段视频采样帧数',4,1,8),n('mediaMaxMB','单个媒体大小上限（MB）',8,1,64),b('mediaIncludeText','附带原消息正文',true,'文字仅作为历史资料。')
  ],['仅读取仍保留的主人 QQ 附件；删除会话后不会恢复。收到新媒体时仍使用 QQ 连接页的下载设置。']),
  ext('image-compat','imageCompat','图片兼容','媒体','转换不兼容图片，并在模型拒绝看图时降级。',[
    s('imageUnsupportedMimes','需要转换的图片格式','image/webp,image/avif','使用 MIME 类型，以逗号分隔；例如 image/webp。'),b('imageStripOnReject','模型拒绝图片后转为文字重试',true,'仅重试一次，并明确说明这次未看到图片。'),n('imageMaxEdge','转换后最长边（像素）',1536,256,4096),n('imageConvertTimeout','转换超时（秒）',20,5,120)
  ]),
  ext('mem-layered','memoryRanking','增强记忆检索','记忆','调整相关性、近期权重和每轮自动回忆。',[
    n('memoryHitWeight','关键词命中权重',10,0.1,30,'越大越优先匹配查询内容。','排序',0.1),n('memoryImportanceWeight','重要程度权重',0.2,0,5,'由原记忆的重要程度决定。','排序',0.1),n('memoryEvidenceWeight','独立证据权重',0.2,0,5,'多次用户证据更可靠；检索本身不增加证据。','排序',0.1),n('memoryRecencyWeight','近期记忆权重',1,0,10,'仅影响排序，不延长记忆寿命。','排序',0.1),n('memoryHalfLifeDays','近期加权半衰期（天）',45,1,3650,'此为排序衰减，不是删除期限。','排序'),n('memoryMinRelevance','最低关键词覆盖率',0,0,1,'0 表示至少一个词命中；提高后减少弱相关结果。','排序',0.05),n('memoryDiversity','结果多样性',0.3,0,1,'降低内容相近的多条记忆重复出现的概率。','排序',0.05),b('memoryAutoRecall','每轮自动回忆',true,'关闭后仍可由模型调用记忆检索。','自动回忆'),n('memoryRecallCount','自动回忆最多条数',6,1,30,'同时受全局每次召回条数约束。','自动回忆'),n('memoryRecallBudget','自动回忆字符预算',2400,200,12000,'包括记忆来源和标识。','自动回忆'),n('memoryTriggerChars','触发回忆的最短文本',0,0,200,'短于此长度不自动回忆。','自动回忆'),n('memoryRecallCooldown','同条记忆重复注入冷却（分钟）',0,0,1440,'0 表示不限制；按会话分别计时。','自动回忆')
  ],['鱼缸统一管理记忆寿命、证据、置顶与删除。原包的第二套记忆库、跨联系人旁听、墓碑重建和自动续命不启用；寿命与容量可在「设置 → 记忆与遗忘」调整。']),
  ext('probability-reply','pokeEnabled','戳一戳回应','聊天','设置回应概率、回戳与连续戳动的冷却。',[
    b('pokeIgnore','无视所有戳一戳',false),n('pokeChance','文字回应概率',0.35,0,1,'0.35 即 35%；本地判定，不额外调用模型。','概率',0.05),n('pokeBackChance','回戳概率',0,0,1,'独立抽取；只对主人戳机器人的事件回应。','概率',0.05),n('pokeCooldown','普通回应冷却（秒）',45,1,3600),b('pokeBurstEnabled','连续戳动管制',false),n('pokeBurstCount','连续次数阈值',5,2,50),n('pokeBurstWindow','统计时间窗（秒）',30,1,600),n('pokeBurstCooldown','连续戳动后静默（秒）',600,1,86400),s('pokeResumeCommand','提前解除静默的口令','/戳','主人发送完全相同的文字时解除静默；留空禁用。')
  ],['只接收当前主人对机器人的私聊戳动；群、其他 QQ 号和管理员名单不适用。恢复口令仍会作为普通主人消息处理。']),
  ext('send-pacing','sendPacing','发送节奏','聊天','按句子长度和媒体类型安排气泡间隔。',[
    e('pacingMode','文字计时方式','speed',[['speed','按每秒字数'],['range','按每字耗时范围']]),n('typingCps','每秒字数',15,1,100),n('pacingMinCharMs','每字最短耗时（毫秒）',60,0,2000),n('pacingMaxCharMs','每字最长耗时（毫秒）',100,0,3000),n('pacingBaseMs','起手时间（毫秒）',0,0,10000),n('pacingMinMs','单条最短等待（毫秒）',0,0,30000),n('typingMaxSeconds','单条最长等待（秒）',8,0,60),b('pacingFirst','首条气泡也等待',false),b('pacingMedia','为纯媒体气泡单独安排间隔',true),n('pacingMediaMinMs','媒体最短间隔（毫秒）',700,0,30000),n('pacingMediaMaxMs','媒体最长间隔（毫秒）',1800,0,60000)
  ],['主人新消息到达时，仍按 QQ 设置中的中断规则取消未发送气泡。']),
  ext('speech-guard','speechGuard','外发内容检查','聊天','防止把内部分析或指定禁词发给主人。',[
    b('speechPromptNudge','提醒模型直接对主人说话',true),e('speechFilter','检查强度','full',[['full','内部标记与开场分析'],['markers','仅内部结构标记'],['off','不做发送前检查']]),e('speechRescue','直接回复被拦截时','rewrite',[['rewrite','同轮请求改写'],['reject','直接返回错误']]),n('speechRetries','每轮最多改写次数',2,0,5),s('speechBannedWords','额外禁词','','以逗号分隔，命中时拦截整条；留空不检查。')
  ],['保留完整技术回答，不按短句字数硬裁剪。采用确定性检查，不调用额外小模型裁判；被拦内容不会先发送。']),
  ext('sticker-restraint','stickerRestraint','表情理解克制','表情','把表情当作语气，按需才展开看图。',[
    b('stickerBlockView','不主动展开表情画面',false,'开启后，新收到或回读的已识别表情不会自动送图；普通照片不受影响。'),b('stickerUseLabel','按表情标签理解语气',true),b('stickerAllowAsked','主人明确要求看图时放行',true),b('stickerNotePrompt','在提示词中提醒克制解读',true),{...s('stickerPrompt','表情理解提示词','主人发表情时默认把它当语气和情绪，不主动逐项解释画面。','可多行微调；保存后下一轮生效。标签与明确询问选项仍会追加对应规则；关闭提示词提醒后不注入。','提示词'),multiline:true,maxLength:8000},s('stickerAskKeywords','额外的看图说法','','以逗号分隔，例如 讲讲这张,看看这个。')
  ]),
  ext('sticker-steal','stickerImprove','表情收藏与避重','表情','控制收藏范围、库容量、候选数和发送频率。',[
    b('stickerAutoCollect','允许模型主动收藏',true,'关闭后只接受主人本轮明确收藏要求。','收藏'),b('stickerOnly','主动收藏只收表情',false,'主人明确要求收藏照片时仍可收藏。','收藏'),n('stickerMaxCount','表情库容量（张）',500,1,2000,'降低上限不删除已有图片，仅停止新增。','收藏'),n('stickerMaxMB','表情库容量（MB）',256,1,1024,'降低上限不删除已有图片。','收藏'),n('stickerItemMB','单张大小上限（MB）',8,1,32,'与下载上限同时生效。','收藏'),n('stickerCandidateCount','给模型的候选数量',12,1,40,'管理界面仍可查看完整库。','候选'),b('stickerAvoidRecent','优先推荐近期少用表情',true,'成功发送后更新使用记录。','候选'),b('stickerShowMeaning','候选附带含义与标签',true,'关闭时只提供素材 ID 与使用记录。','候选'),e('stickerFrequency','主动配图频率','occasional',[['rare','很少'],['occasional','偶尔'],['normal','适中'],['often','经常']],'这是聊天风格提示，实际发送另受配额限制。','发送'),n('stickerSendInterval','两轮发表情至少间隔（秒）',0,0,3600,'0 不限制；适用于本地表情和在线收藏图。','发送'),n('stickerDailyLimit','每天最多发送（张）',40,0,500,'0 表示不允许发送表情；按当前 QQ 账号计数。','发送')
  ],['当前仅主人私聊，权限沿用主人身份。收录通过当前会话真实附件完成，不后台扫描其他聊天、不自动删图；可在表情库查看、上传和移除素材。']),
  ext('subtext','subtext','言外之意','聊天','调整语境理解深度与不确定时的回应方式。',[
    e('subtextDepth','理解深度','standard',[['gentle','轻度 · 以字面为主'],['standard','标准 · 结合上下文'],['deep','深入 · 多考虑语境']]),b('subtextAsk','拿不准时轻轻确认',true),b('subtextCare','低落时多陪一句',true),n('subtextMaxHints','每轮最多加入弱线索',2,0,3),e('subtextScope','生效入口','all',[['all','桌面与 QQ 私聊'],['qq','仅 QQ 私聊'],['desktop','仅桌面']]),s('subtextPersona','仅对指定名称生效','','匹配鱼缸的正式名称或昵称；留空对当前人设生效。')
  ],['弱线索只是可能性，不写入事实记忆、不改固定人设。']),
  ext('token-saver','tokenSaver','上下文节省','效率','缩短送入模型的历史与工具结果，保留原始档案。',[
    e('tokenHistoryMode','历史策略','full',[['full','沿用鱼缸历史预算'],['window','仅保留最近消息'],['digest','最近消息 + 早期原文摘录']]),n('tokenRecentMessages','保留最近消息数',14,2,100),n('tokenDigestChars','早期摘录字符预算',600,100,4000),b('tokenTrimDescriptions','精简工具说明',false,'保留核心权限与参数约束；原始说明不修改。'),n('tokenDescriptionChars','工具说明目标字符数',500,100,2000,'权限与回执约束优先保留，必要时超过此目标。'),n('toolResultChars','单次工具结果字符预算',12000,2000,40000,'截断结果仍保留状态、失败原因和回执。')
  ]),
  ext('agent-reach','agentReach','网页与订阅','工具','阅读公开网页、订阅源并搜索 B 站。',[
    b('reachWeb','提供网页阅读',true),b('reachFeed','提供 RSS / Atom 阅读',true),b('reachBilibili','提供 B 站搜索',true),n('reachMaxChars','网页正文字符上限',20000,500,40000),n('reachFeedLimit','订阅最多条目',20,1,50),n('reachSearchLimit','搜索最多结果',10,1,50),n('reachDownloadMB','单次下载上限（MB）',2,1,10),n('reachTimeout','单次读取超时（秒）',30,5,120)
  ],['原技能未声明自定义参数；这里提供鱼缸适配层的实际控制。静态读取，无法访问需登录的页面；B 站拒绝请求时会如实报告。']),
  ext('calculator','calculator','计算器','工具','四则、幂与函数计算，支持常见进制。',[
    e('calculatorAngle','三角函数角度单位','radians',[['radians','弧度'],['degrees','角度']]),n('calculatorPrecision','显示有效数字',15,1,16),e('calculatorBase','默认输出进制','10',[['10','十进制'],['2','二进制'],['8','八进制'],['16','十六进制']])
  ],['原技能没有配置项；这里增加角度、显示精度和默认输出进制。使用有限精度数值运算；进制转换要求安全整数。']),
  ext('private-chat-archive','privateArchive','私聊原文检索','记忆','按关键词、日期查找保留的聊天与上下文。',[
    n('archiveDefaultHits','默认返回条数',20,1,50),n('archiveMaxHits','最多返回条数',40,1,100),n('archiveContext','命中前后各附几条',2,0,5),n('archiveTextChars','单条消息字符上限',1600,80,4000),e('archiveChannels','查询入口范围','all',[['all','主人桌面与 QQ 私聊'],['qq','仅 QQ 私聊'],['desktop','仅桌面']]),e('archiveRole','消息角色','all',[['all','主人和肥鱼'],['user','仅主人'],['assistant','仅肥鱼']]),e('archiveOrder','排序方式','newest',[['newest','最近优先'],['oldest','最早优先']])
  ],['直接检索鱼缸已有档案，实时生效；不复制归档、不另建心绪系统，不恢复已删除记录。保留期限与容量在「设置 → 会话与档案」调整。']),
  ext('reply-meme','replyMeme','在线回复配图','表情','按含义与角色选择梗鲸表情，收藏后发送。',[
    b('memeAutoReply','允许主动配图',true),n('memeDefaultCount','用户点图默认张数',1,1,3),n('memeMaxCount','每轮最多张数',3,1,3),n('memeCooldown','主动配图冷却（秒）',60,0,3600),s('memeCharacter','默认角色','DeepSeek','留空或 auto 表示不限；用户明确指定可覆盖。'),n('memeMinSide','优先短边像素',160,0,2048,'同等相关性优先清楚图片；尺寸未知时仍如实保留候选。'),n('memePoolSize','匹配候选池',12,1,40),n('memeCacheMinutes','图库缓存（分钟）',15,1,1440)
  ],['主动配图每轮最多一张；主人明确点图可用多张。只下载刚搜索到的受信原图，发送仍受表情库配额与 QQ 发送限制。']),
  ext('trendy-memes','trendyMemes','网络流行梗','工具','查询和管理本地梗库，也可按主人原话收录新词。',[
    n('memeLookupResults','聊天查询最多返回条数',3,1,5),n('memeIndexLimit','聊天目录最多返回条数',30,1,200),b('memeAllowTeach','允许聊天中收录新梗',true,'需要主人真实原话；标注来源为用户提供。')
  ]),
  ext('video-hearing','videoHearing','听见视频','媒体','抽取视频音轨并交给配置的转写服务。',[
    s('asrUrl','转写服务地址','','可填完整接口地址；选用基地址模式时自动补充接口路径。','服务'),e('asrAddressMode','地址类型','endpoint',[['endpoint','完整接口地址'],['base','服务基地址']],'已有完整地址保持原样。','服务'),e('asrStyle','接口风格','auto',[['auto','自动判断'],['openai','表单音频上传'],['mimo','MiMo 音频消息']],'自动模式仅对 xiaomimimo.com 使用 MiMo 风格。','服务'),s('asrModel','转写模型','','填写服务支持的模型名。','服务'),{...s('asrKey','转写密钥','','留空保留；仅明确清除时删除。','服务'),secret:true},e('asrLanguage','视频语种','auto',[['auto','自动识别'],['zh','中文'],['en','英文']],'','处理'),n('videoSeconds','最多处理时长（秒）',180,5,600,'超过时只处理前面这段。','处理'),n('videoMaxMB','视频大小上限（MB）',60,1,128,'还受 QQ 接收下载设置限制。','处理'),n('audioMaxMB','音轨大小上限（MB）',20,1,32,'','处理'),n('asrTimeout','处理与识别超时（秒）',120,10,300,'从抽音轨开始计算。','处理'),s('videoFfmpegPath','ffmpeg 可执行文件路径','','留空沿用 QQ 设置或自动查找；填写服务器上的路径。','处理')
  ],['音轨会上传至你配置的服务。没有设置服务时只能看已有视频采样画面。无需安装原包的 SnowLuma 原生插件。']),
  ext('video-analysis','videoAnalysis','视频解析','媒体','为已接入的视频来源生成分镜、字幕与局部放大。',[
    n('videoStoryboardTotalCells','每段视频总分镜数',16,1,160,'整段视频的目标抽帧数。总分镜数设为 48、每张设为 16 时，会生成 3 张图。','画面'),
    n('videoStoryboardCells','每张分镜图最多格数',16,9,24,'按时间顺序拼图，最后一张可少于此格数。','画面'),
    n('videoSourceMB','单个视频流大小上限（MB）',90,8,128,'在线来源超过上限时可尝试较低画质。','画面'),
    {...s('videoResultPrompt','视频解析后系统提示词','只按实际获得的图像、字幕和转写回答。结合主人本轮消息自然回应，需要描述画面时按时间顺序组织。','整段视频解析返回结果后，在肥鱼组织回复时生效。留空可清除这段提示。','提示词'),multiline:true,maxLength:8000}
  ],['目前支持 B 站视频和主人 QQ 私聊里的视频附件。转写仍使用「听见视频」的设置。']),
  ext('bilibili-bridge','biliBridge','B 站桥','媒体','用扫码绑定的账号浏览推荐、关注动态和搜索，向视频解析提供来源。',[
    e('biliQuality','视频画质上限','1080',[['1080','1080p'],['720','720p']],'优先使用该画质；流不可用或超过上限时尝试更低画质。','视频')
  ],['只读：可浏览、搜索和读取内容；不会点赞、评论、投币或关注。账号凭证仅保存在鱼缸服务器。']),
  ext('qzone-sweeper','qzoneEnabled','QQ 空间','社交','阅读白名单动态，设置主动读取与互动额度。',[
    s('qzoneAllowed','允许的 QQ 账号','','逗号分隔；留空仅主人。','账号'),s('qzoneBlocked','排除的 QQ 账号','','排除名单优先。','账号'),b('qzoneAutoScan','定时读取空间',false,'仅读取，不自动点赞或评论。','读取'),n('qzoneInterval','自动读取间隔（分钟）',60,5,1440,'','读取'),s('qzoneQuietHours','免打扰时段','','例如 01:00-08:00；新加坡时间，暂停定时读取与互动。','读取'),n('qzonePageSize','每个账号拉取条数',12,1,50,'','读取'),n('qzoneMaxAuthors','每次最多读取账号数',5,1,20,'','读取'),n('qzonePostsPerAuthor','每个账号保留动态数',3,1,20,'','读取'),n('qzonePostAgeHours','只读取与互动几小时内的动态',168,1,720,'','读取'),b('qzoneInteract','允许模型点赞和评论',false,'必须由本会话刚刚真实读取。','互动'),n('qzoneDailyLimit','每天互动总上限',5,1,100,'按新加坡自然日计算。','互动'),n('qzoneLikeLimit','每天最多点赞',8,0,100,'0 禁止点赞。','互动'),n('qzoneCommentLimit','每天最多评论',3,0,50,'0 禁止评论。','互动'),n('qzoneHourlyLimit','每小时动作上限',6,1,60,'','互动'),n('qzoneCooldown','两个动作最少间隔（秒）',60,60,86400,'','互动'),s('qzoneBannedWords','评论额外禁词','','逗号分隔，命中时不发送。','互动')
  ],['仅对白名单好友互动；定时任务不会主动发消息。未知发送结果保留记录且不重试。群提醒不启用。'])
];
export const ALL_FEATURE_FIELDS=EXTENSION_CATALOG.flatMap(x=>x.fields);
export const FEATURE_FIELDS=ALL_FEATURE_FIELDS.filter(x=>!x.secret).map(x=>[x.key,x.label,x.type,x.default,x.min,x.max]);
export const FEATURE_DEFAULTS=Object.fromEntries(ALL_FEATURE_FIELDS.map(f=>[f.key,f.default]));
const pairs=[['pacingMinCharMs','pacingMaxCharMs'],['pacingMediaMinMs','pacingMediaMaxMs'],['archiveDefaultHits','archiveMaxHits'],['memeDefaultCount','memeMaxCount']];
export function validateFeatures(input,previous={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('扩展配置无效');
  const out={};
  const legacy={videoStoryboardCells:input.biliFrames>=9?input.biliFrames:undefined,videoSourceMB:input.biliVideoMB};
  legacy.videoStoryboardTotalCells=input.videoStoryboardCells??previous.videoStoryboardCells??legacy.videoStoryboardCells;
  for(const f of ALL_FEATURE_FIELDS){
    if(f.secret)continue;
    const v=input[f.key]??previous[f.key]??legacy[f.key]??f.default;
    if(typeof v!==f.type||f.type==='number'&&(!Number.isFinite(v)||v<f.min||v>f.max||f.step===1&&!Number.isInteger(v))||f.type==='string'&&(v.length>(f.maxLength||2048)||(f.multiline?/\0/:/[\r\n\0]/).test(v))||f.options&&!f.options.some(o=>o.value===v))throw new Error('扩展配置无效：'+f.label);
    out[f.key]=v;
  }
  for(const [low,high] of pairs)if(out[low]>out[high])throw new Error(ALL_FEATURE_FIELDS.find(f=>f.key===low).label+'不能超过对应上限');
  if(out.pacingMinMs>out.typingMaxSeconds*1000)throw new Error('最短等待不能超过最长等待');
  if(out.asrUrl){let u;try{u=new URL(out.asrUrl);}catch{throw new Error('转写服务地址无效');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.hash||u.search)throw new Error('转写地址须为不含凭据和查询参数的 HTTP(S) 地址');}
  for(const key of ['qzoneAllowed','qzoneBlocked'])if(out[key]&&!/^\s*\d{5,12}(?:\s*[,，]\s*\d{5,12})*\s*$/.test(out[key]))throw new Error('空间账号请填写 QQ 号，以逗号分隔');
  if(out.qzoneQuietHours&&!/^(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/.test(out.qzoneQuietHours))throw new Error('免打扰时段格式为 HH:MM-HH:MM');
  if(out.imageUnsupportedMimes&&!out.imageUnsupportedMimes.split(/[,，]/).every(x=>/^image\/(?:png|jpeg|gif|webp|avif|bmp|tiff|heic|heif)$/.test(x.trim())))throw new Error('请填写支持转换的图片 MIME 类型');
  if(input.clearAsrKey!==undefined&&typeof input.clearAsrKey!=='boolean')throw new Error('清除密钥选项无效');
  const key=input.clearAsrKey?'':input.asrKey||previous.asrKey||'';if(typeof key!=='string'||key.length>4096||/[\r\n\0]/.test(key))throw new Error('转写密钥无效');out.asrKey=key;return out;
}
