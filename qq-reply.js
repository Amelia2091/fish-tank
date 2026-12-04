import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {assertSpeech,pacingDelay} from './enhancement-utils.js';
import {mdToPlain,splitForQQ} from './vendor/qq-agent/md-to-plain.js';

export const QQ_REPLY_TOOL={name:'qq_reply',description:'完成本轮 QQ 回复：提交按顺序发送的气泡；之后无需补一句文字。可纯表情、纯文字、文字→表情→文字，或一个气泡图文混合。bubblesJson 是二维 OneBot 消息段数组，外层每项是一个独立气泡。例如 [[{"type":"text","data":{"text":"诶？"}}],[{"type":"sticker","data":{"id":"查询得到的真实表情ID"}}]]。图片/语音/视频/文件优先用 data.assetId。普通聊天通常 1–4 条，有必要才多条；详细解答保留完整内容。operationId 本轮固定，重试复用。',parameters:{type:'object',properties:{operationId:{type:'string'},bubblesJson:{type:'string'}},required:['operationId','bubblesJson'],additionalProperties:false}};
export const QQ_NATURAL_STYLE='QQ 日常交流要简短、自然，先回应当下语境。短句、接梗、只发一张合适的表情都可以；不强制撒娇、角色动作括号、连续反问或每次称呼主人。不要把闲聊写成说明书，不主动讲接口、模型输入、编码等实现细节。能力不足只需一句准确说明；被追问技术原因时再解释。技术问答、任务结果和主人要求详细说明时，完整准确优先。用 qq_reply 自己决定气泡数量与图文顺序；独立的简短回应和补充句分别放进外层数组的不同气泡，不要只在同一条文字里加空行冒充分开发送。不要按字数或每个标点凑气泡。不为了显得像人而编造经历、身体状态或已完成的行为。';

export function summarizeBubble(parts){return parts.map(p=>p.type==='text'?String(p.data.text||''):p.type==='sticker'?`[表情：${p.data.note||p.data.id}]`:`[${({image:'图片',record:'语音',video:'视频',file:'文件',face:'QQ 表情',reply:'引用',node:'转发'})[p.type]||p.type}]`).join('');}
export function fallbackBubbles(text,{natural=false}={}){
  // Do not destroy code/URLs in technical answers. Markdown cleanup is for ordinary prose.
  const value=/`|https?:\/\/|^\s{4}\S/m.test(text)?text:mdToPlain(text);
  // Empty lines separate short conversational bubbles; keep single line breaks inside each bubble.
  const paragraphs=value.split(/\r?\n[ \t]*\r?\n+/).map(s=>s.trim()).filter(Boolean);
  const structured=/`|https?:\/\/|^\s*(?:[-*+•]\s|\d+[.)、]\s*|#{1,6}\s|>|\|)|^\s{4}\S/m.test(text);
  const chunks=natural&&!structured&&Array.from(value).length<=600&&paragraphs.length>=2&&paragraphs.length<=4&&paragraphs.every(s=>Array.from(s).length<=240)?paragraphs:[value];
  return chunks.flatMap(s=>splitForQQ(s,1800)).filter(s=>s.trim()).map(text=>[{type:'text',data:{text}}]);
}
export function interruptedError(reason='主人发来新消息，已停止余下气泡'){const e=new Error(reason);e.qqInterrupted=true;return e;}

export class QQReplies {
  constructor(bridge,{wait=delay,random=Math.random}={}){this.bridge=bridge;this.wait=wait;this.random=random;}
  async prepare(args,sessionId,signal){
    const b=this.bridge,t=b.activeTurn;b.assertTurn(sessionId,t);
    if(typeof args.operationId!=='string'||!args.operationId.trim()||args.operationId.length>100)throw new Error('operationId 必须是稳定的动作名');
    if(t.replyPlan){if(t.replyPlan.operationId===args.operationId)return {prepared:true,duplicate:true};throw new Error('本轮已有回复计划，请勿重复提交');}
    if(typeof args.bubblesJson!=='string'||args.bubblesJson.length>512000)throw new Error('气泡内容过大或格式无效');
    let input;try{input=JSON.parse(args.bubblesJson);}catch{throw new Error('bubblesJson 必须是有效 JSON 数组');}
    if(!Array.isArray(input)||!input.length||input.length>12)throw new Error('每次提交 1–12 个气泡');
    const bubbles=[],prepared=[];let textBytes=0,mediaBytes=0,partsCount=0;
    for(const raw of input){
      if(!Array.isArray(raw)||!raw.length)throw new Error('每个气泡必须是非空消息段数组');
      const parts=structuredClone(raw),resolved=[];
      for(const p of parts)if(p?.type==='text')assertSpeech(p.data?.text,b.enhancements?.config||false);
      for(const p of parts){
        if(++partsCount>60||!p||typeof p.type!=='string'||!p.data||typeof p.data!=='object'||Array.isArray(p.data))throw new Error('消息段格式无效或数量超过 60');
        if(p.type==='text'){if(typeof p.data.text!=='string'||!p.data.text.trim())throw new Error('文字气泡不能为空');textBytes+=p.data.text.length;if(textBytes>60000)throw new Error('本轮文字过长');}
        if(p.type==='sticker'){const row=b.stickers.get(p.data.id);p.data={id:row.id,note:row.desc};resolved.push(b.stickers.segment(row.id));}else resolved.push(p);
      }
      if(parts.some(p=>p.type==='file')&&parts.length!==1)throw new Error('文件请放在独立气泡中');
      if(parts.some(p=>p.type==='node')&&!parts.every(p=>p.type==='node'))throw new Error('合并转发请放在独立气泡中');
      if(parts.length>1&&parts.filter(p=>p.type==='text').reduce((n,p)=>n+Array.from(p.data.text).length,0)>1800)throw new Error('图文气泡的文字超过 1800 字，请将长文字放在独立气泡中');
      if(parts.length===1&&parts[0].type==='text'){
        for(const p of fallbackBubbles(parts[0].data.text,{natural:b.config.naturalReplies!==false})){bubbles.push(p);prepared.push(p);}continue;
      }
      const ready=await b.media.outbound(resolved,signal);b.assertTurn(sessionId,t);
      mediaBytes+=JSON.stringify(ready).length;if(mediaBytes>180*1024*1024)throw new Error('本轮媒体总量过大');
      bubbles.push(parts);prepared.push(ready);
    }
    if(bubbles.length>48)throw new Error('回复超过 48 个气泡，请分轮处理');
    t.replyPlan={operationId:args.operationId,bubbles,prepared};
    return {prepared:true,bubbles:bubbles.length,receipt:'回复已准备，随后由 QQ 桥发送；当前尚无发送回执。'};
  }
  async deliver(plan,sessionId,signal,onProgress){
    const b=this.bridge,t=b.activeTurn;b.assertTurn(sessionId,t);t.replySending=true;t.waitController=new AbortController();
    const result={status:'sent',bubbles:[],plannedCount:plan.bubbles.length};
    for(let i=0;i<plan.bubbles.length;i++){
      try{
        b.assertTurn(sessionId,t);signal?.throwIfAborted();
        if(i>0||b.enhancements?.config.sendPacing&&b.enhancements.config.pacingFirst){
          // Adapted from QQ-agent SendQueue's bounded random/length-based gap.
          const min=(b.config.bubbleMinSeconds??0.7)*1000,max=(b.config.bubbleMaxSeconds??1.8)*1000;
          const length=summarizeBubble(plan.bubbles[i]).length;
          const cfg=b.enhancements?.config;
          const gap=cfg?.sendPacing?pacingDelay(plan.bubbles[i],cfg,this.random):Math.min(max,Math.max(min,(min+this.random()*(max-min))*0.5+length*20*0.5));
          if(gap>0)await this.wait(gap,undefined,{signal:signal?AbortSignal.any([signal,t.waitController.signal]):t.waitController.signal});
        }
        b.assertTurn(sessionId,t);
        const operationId='reply:'+createHash('sha256').update(plan.operationId).digest('hex').slice(0,32)+':'+i;
        const row=await b.sendMessage({operationId,segmentsJson:JSON.stringify(plan.bubbles[i])},sessionId,signal,plan.prepared?.[i]);
        if(row.isError){result.status=row.status==='failed'&&result.bubbles.length?'partial':row.status;result.error=row.error;result.uncertain=row.status==='delivery_unknown'?summarizeBubble(plan.bubbles[i]):undefined;result.failedIndex=i;result.failedReceipt={messageIds:row.messageIds,fileIds:row.fileIds};break;}
        result.bubbles.push({index:i,text:summarizeBubble(plan.bubbles[i]),messageIds:row.messageIds,fileIds:row.fileIds});onProgress?.(result);
      }catch(e){result.status=t.interrupted?'interrupted':result.bubbles.length?'partial':'failed';result.error=b.safeError(t.interrupted?interruptedError(t.interruptReason):e);break;}
    }
    t.replySending=false;onProgress?.(result);return result;
  }
}
