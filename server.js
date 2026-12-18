// Кристальная шахта v2: сервер + Telegram-бот. Без зависимостей, Node 18+
const http=require('http'),fs=require('fs'),crypto=require('crypto'),path=require('path');
const E=process.env,TOKEN=E.BOT_TOKEN||'',ADMIN=String(E.ADMIN_ID||''),PORT=E.PORT||3000,URL_=E.PUBLIC_URL||'';
const CHANNEL=E.CHANNEL||'',FUND_PCT=+E.FUND_PCT||30,FUND_SEED=+E.FUND_SEED||0,KZT_RUB=+E.KZT_PER_RUB||5;
let BOT_USER=E.BOT_USERNAME||'';
const UP={pick:[15,1.5],miner:[50,1.18],drill:[400,1.2],tnt:[3000,1.22]};
const CARDS={ru:{card:E.CARD_RU||'2202208234700988',name:'Карты РФ',cur:'₽'},kz:{card:E.CARD_KZ||'4400430244171804',name:'KZT (Казахстан)',cur:'₸'}};
const ITEMS={
 start:{n:'Стартовый набор',d:'20 000 💎 · можно взять один раз',ru:50,kz:250,gem:20000,once:1},
 pop:{n:'Популярный набор',d:'150 000 💎',ru:150,kz:750,gem:150000,hot:1},
 big:{n:'Большой набор',d:'500 000 💎',ru:400,kz:2000,gem:500000},
 b24:{n:'Ускоритель ×2',d:'Двойная добыча на 24 часа',ru:40,kz:200},
 pass:{n:'Недельный пропуск',d:'+50% к добыче и ×3 подарок до вайпа',ru:100,kz:500},
 vip:{n:'Золотая кирка',d:'Тап ×2 навсегда',ru:150,kz:800},
 sk_ruby:{n:'Скин «Рубин» ❤️',d:'Красный кристалл',ru:60,kz:300,skin:'ruby'},
 sk_ame:{n:'Скин «Аметист» 💜',d:'Фиолетовый кристалл',ru:60,kz:300,skin:'ame'},
 sk_gold:{n:'Скин «Золото» 💛',d:'Золотой кристалл',ru:60,kz:300,skin:'gold'}};
const DBF=path.join(E.DATA_DIR||__dirname,'data.json');
const wk=()=>{const d=new Date(),k=(d.getUTCDay()+6)%7;return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()-k)).toISOString().slice(0,10)};
let D={users:{},history:[],pay:{n:0,seq:0},orders:{},fund:0,remind:'',week:wk()},dirty=0;
try{Object.assign(D,JSON.parse(fs.readFileSync(DBF,'utf8')))}catch{}
D.orders=D.orders||{};D.pay=D.pay||{n:0};D.pay.seq=D.pay.seq||0;D.fund=D.fund||0;
setInterval(()=>{if(dirty){fs.writeFileSync(DBF+'.tmp',JSON.stringify(D));fs.renameSync(DBF+'.tmp',DBF);dirty=0}},5000);
const fresh=name=>({name,vip:false,c:0,tot:0,u:{pick:0,miner:0,drill:0,tnt:0},boost:0,b24:0,pass:'',daily:'',last:Date.now(),tapT:Date.now(),tapB:30,adT:0,streak:0,lastDay:'',refs:0,ref:'',medals:0,done:{},skins:[],skin:'',bought:{},ntf:0,top3:0});
const norm=u=>{const f=fresh(u.name);for(const k in f)if(u[k]===undefined)u[k]=f[k]};
const cost=(u,k)=>Math.ceil(UP[k][0]*Math.pow(UP[k][1],u.u[k]));
const mul=(u,t)=>((t<u.boost||t<u.b24)?2:1)*(u.pass===D.week?1.5:1);
const ps=(u,t)=>(u.u.miner+8*u.u.drill+50*u.u.tnt)*mul(u,t);
const tp=(u,t)=>(1+u.u.pick)*(u.vip?2:1)*mul(u,t);
const wipeIn=()=>Date.parse(D.week)+7*864e5-Date.now();
const promo=()=>{const d=new Date().getUTCDay();return{sale:wipeIn()<864e5?0.8:1,x2:d===0||d===6}};
const price=(k,m)=>Math.round(ITEMS[k][m]*promo().sale);
const owned=(u,k)=>{const it=ITEMS[k];return !!((k==='vip'&&u.vip)||(it.skin&&u.skins.includes(it.skin))||(it.once&&u.bought[k]))};
const prizeList=()=>{const f=Math.floor(D.fund+FUND_SEED);return[.5,.3,.2].map(p=>Math.floor(f*p))};
function grant(u,o){const it=ITEMS[o.item];if(it.gem)u.c+=it.gem*(o.x||1);if(o.item==='b24')u.b24=Math.max(Date.now(),u.b24)+864e5;if(o.item==='pass')u.pass=D.week;if(o.item==='vip')u.vip=true;if(it.skin){if(!u.skins.includes(it.skin))u.skins.push(it.skin);u.skin=it.skin}u.bought[o.item]=1}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function tg(m,p){if(!TOKEN)return;try{const r=await fetch(`https://api.telegram.org/bot${TOKEN}/${m}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p)});return (await r.json()).result}catch(e){console.log(m,e.message)}}
const ranked=()=>Object.entries(D.users).filter(([,x])=>x.tot>0).sort((a,b)=>b[1].tot-a[1].tot);
// ВАЙП раз в неделю (понедельник 00:00 UTC): сброс, медали и призы топ-3
function roll(){const w=wk();if(D.week===w)return;
 const pr=prizeList(),top=ranked().slice(0,3);
 D.history.push({week:D.week,top:top.map(([id,x],i)=>({id,name:x.name,tot:Math.floor(x.tot),prize:pr[i]}))});
 top.forEach(([id,x],i)=>{x.medals=(x.medals||0)+1;tg('sendMessage',{chat_id:id,text:`🏆 Неделя закончилась! Ты на ${i+1} месте. Приз: ${pr[i]} ₽. Админ скоро свяжется с тобой.`})});
 if(ADMIN)tg('sendMessage',{chat_id:ADMIN,text:'🏁 Итоги недели '+D.week+'\n'+(top.map(([id,x],i)=>`${i+1}. ${x.name} (id ${id}) — ${Math.floor(x.tot)} → ${pr[i]} ₽`).join('\n')||'Никто не играл')});
 for(const id in D.users)Object.assign(D.users[id],{c:0,tot:0,u:{pick:0,miner:0,drill:0,tnt:0},boost:0,pass:'',last:Date.now(),tapB:30,top3:0});
 D.week=w;D.fund=0;D.remind='';dirty=1}
// Уведомления: «обошли» и напоминание за ~3 часа до вайпа
setInterval(async()=>{roll();const now=Date.now(),top=ranked();
 top.forEach(([id,x],i)=>{const in3=i<3;if(x.top3&&!in3&&now-x.ntf>6*36e5){x.ntf=now;tg('sendMessage',{chat_id:id,text:`⚔️ Тебя вытеснили из топ-3! Сейчас ты на ${i+1} месте. Зайди и верни призовое место.`})}x.top3=in3?1:0});
 if(wipeIn()<3*36e5&&D.remind!==D.week){D.remind=D.week;for(const [i,[id]] of top.entries()){tg('sendMessage',{chat_id:id,text:`⏰ До вайпа около 3 часов! Ты на ${i+1} месте. Топ-3 получают призы.`,reply_markup:{inline_keyboard:[[{text:'💎 Играть',web_app:{url:URL_}}]]}});await sleep(60)}}
 dirty=1},5*60000);
setInterval(roll,60000);roll();
function auth(req){const h0=req.headers;
 if(E.DEV&&h0['x-dev'])return{id:String(h0['x-dev']),name:'Dev'+h0['x-dev']};
 const p=new URLSearchParams(h0['x-init']||''),h=p.get('hash');p.delete('hash');
 const s=[...p.entries()].map(([k,v])=>k+'='+v).sort().join('\n');
 const key=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest();
 if(!h||crypto.createHmac('sha256',key).update(s).digest('hex')!==h||Date.now()/1e3-p.get('auth_date')>86400)return null;
 const u=JSON.parse(p.get('user'));return{id:String(u.id),name:String(u.first_name||u.username||'Игрок').slice(0,20)}}
let topC={t:0,l:[]};
const topL=()=>{if(Date.now()-topC.t>3000)topC={t:Date.now(),l:ranked().map(e=>e[1])};return topC.l};
async function act(a,b){roll();const now=Date.now();
 const u=D.users[a.id]||(D.users[a.id]=fresh(a.name));norm(u);u.name=a.name;
 const dt=Math.min((now-u.last)/1e3,3600),g=ps(u,now)*dt*(dt>60?.5:1);u.c+=g;u.tot+=g;u.last=now;
 const today=new Date().toISOString().slice(0,10);let extra={};
 if(b.a==='tap'){u.tapB=Math.min(30,u.tapB+Math.max(0,(now-u.tapT)/1e3)*12);u.tapT=now;
  const n=Math.min(Math.floor(b.n)||0,Math.floor(u.tapB),60);u.tapB-=n;const t=n*tp(u,now);u.c+=t;u.tot+=t}
 if(b.a==='buy'&&UP[b.k]&&u.c>=cost(u,b.k)){u.c-=cost(u,b.k);u.u[b.k]++}
 if(b.a==='daily'&&u.daily!==today){const y=new Date(now-864e5).toISOString().slice(0,10);u.streak=u.lastDay===y?u.streak+1:1;u.lastDay=today;u.daily=today;
  let g2=500+200*Math.min(u.streak-1,6);if(u.streak%7===0)g2+=5000;if(u.pass===D.week)g2*=3;u.c+=g2;u.tot+=g2;extra.got=g2}
 if(b.a==='boost'&&now-u.adT>3e5){u.adT=now;u.boost=now+3e4}
 if(b.a==='skin'&&(b.k===''||u.skins.includes(b.k)))u.skin=b.k;
 if(b.a==='task'){if(b.k==='inv3'&&!u.done.inv3&&u.refs>=3){u.done.inv3=1;u.c+=10000}
  if(b.k==='sub'&&CHANNEL&&!u.done.sub){const r=await tg('getChatMember',{chat_id:CHANNEL,user_id:+a.id});
   if(r&&['member','administrator','creator'].includes(r.status)){u.done.sub=1;u.c+=3000}else extra.err='Не вижу подписку. Подпишись и нажми ещё раз.'}}
 if(b.a==='order'){const it=ITEMS[b.item],c=CARDS[b.m];
  if(it&&c&&!owned(u,b.item)){let o=Object.values(D.orders).find(x=>x.uid===a.id&&x.status==='new'&&x.item===b.item&&x.m===b.m);
   if(!o){const id=++D.pay.seq;o=D.orders[id]={id,uid:a.id,name:a.name,m:b.m,item:b.item,status:'new',t:now}}
   o.amount=price(b.item,b.m);o.x=(it.gem&&promo().x2)?2:1;extra.order={id:o.id,item:o.item,m:o.m,amount:o.amount,cur:c.cur,card:c.card,name:c.name}}}
 if(b.a==='paid'){const o=D.orders[b.id];if(o&&o.uid===a.id&&o.status==='new'){o.status='wait';
  tg('sendMessage',{chat_id:ADMIN,text:`💳 Заказ #${o.id}\n${a.name} (id ${a.id}) нажал «Я оплатил»\nТовар: ${ITEMS[o.item].n}\n${CARDS[o.m].name}: ${o.amount} ${CARDS[o.m].cur}\nПроверь поступление на карту и подтверди.`,reply_markup:{inline_keyboard:[[{text:'✅ Подтвердить',callback_data:'ok:'+o.id},{text:'❌ Отклонить',callback_data:'no:'+o.id}]]}})}extra.wait=true}
 dirty=1;const top=topL(),pr=prizeList();
 return{...extra,uid:a.id,bot:BOT_USER,c:u.c,u:u.u,vip:u.vip,boost:u.boost,b24:u.b24,pass:u.pass===D.week,daily:u.daily===today,streak:u.streak,refs:u.refs,done:u.done,skin:u.skin,skins:u.skins,channel:CHANNEL,
  ps:ps(u,now),tap:tp(u,now),costs:Object.fromEntries(Object.keys(UP).map(k=>[k,cost(u,k)])),
  shop:Object.entries(ITEMS).map(([k,it])=>({k,n:it.n,d:it.d,hot:it.hot,g:it.gem?'pack':it.skin?'skin':'boost',skin:it.skin||'',ru:price(k,'ru'),kz:price(k,'kz'),oru:it.ru,okz:it.kz,own:owned(u,k)})),
  promo:promo(),top:top.slice(0,10).map(x=>({name:x.name,tot:Math.floor(x.tot),me:x===u,skin:x.skin,medals:x.medals})),rank:top.indexOf(u)+1,tot:Math.floor(u.tot),
  end:Date.parse(D.week)+7*864e5,fund:Math.floor(D.fund+FUND_SEED),prizes:pr,ads:E.ADSGRAM_BLOCK||'',
  hall:D.history.slice(-5).reverse().map(h=>({week:h.week,top:h.top.map(t=>t.name)}))}}
const page=fs.readFileSync(path.join(__dirname,'public/index.html'));
http.createServer((req,res)=>{
 if(req.method==='POST'&&req.url==='/api'){let s='';req.on('data',d=>{s+=d;if(s.length>2e3)req.destroy()});
  req.on('end',async()=>{try{const a=auth(req);if(!a){res.writeHead(401);return res.end()}
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(await act(a,JSON.parse(s||'{}'))))}catch(e){res.writeHead(400);res.end()}});return}
 res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(page)}).listen(PORT,()=>console.log('http://localhost:'+PORT));
// Бот
const kb={inline_keyboard:[[{text:'💎 Играть',web_app:{url:URL_}}]]};
async function handle(x){
 if(x.callback_query){const q=x.callback_query;if(String(q.from.id)!==ADMIN)return;const [k,id]=(q.data||'').split(':'),o=D.orders[id];
  if(o&&o.status==='wait'){const ok=k==='ok';o.status=ok?'done':'rejected';
   if(ok){const u=D.users[o.uid];if(u){norm(u);grant(u,o)}D.pay.n++;D.pay[o.m]=(D.pay[o.m]||0)+o.amount;D.fund+=(o.m==='ru'?o.amount:o.amount/KZT_RUB)*FUND_PCT/100}
   tg('sendMessage',{chat_id:o.uid,text:ok?`✨ Оплата подтверждена: ${ITEMS[o.item].n}. Спасибо!`:'❌ Оплату не нашли. Если ты платил, напиши админу.'});
   tg('editMessageText',{chat_id:q.message.chat.id,message_id:q.message.message_id,text:q.message.text+'\n\n'+(ok?'✅ Подтверждено':'❌ Отклонено')});dirty=1}
  return tg('answerCallbackQuery',{callback_query_id:q.id})}
 const m=x.message;if(!m)return;const id=String(m.from.id);
 if(m.text&&m.text.startsWith('/start')){const isNew=!D.users[id];const u=D.users[id]||(D.users[id]=fresh(String(m.from.first_name||'Игрок').slice(0,20)));
  const rid=(m.text.split(' ')[1]||'').replace('ref_','');
  if(isNew&&rid&&rid!==id&&D.users[rid]){u.ref=rid;u.c+=3000;const r=D.users[rid];norm(r);r.refs++;r.c+=3000;tg('sendMessage',{chat_id:rid,text:'🎉 По твоей ссылке пришёл друг: +3000 💎'})}
  dirty=1;return tg('sendMessage',{chat_id:id,text:'Добро пожаловать в Кристальную шахту! Каждую неделю вайп, топ-3 делят призовой фонд.',reply_markup:kb})}
 if(id===ADMIN&&m.text==='/stats'){const us=Object.values(D.users),day=us.filter(u=>Date.now()-u.last<864e5).length;
  return tg('sendMessage',{chat_id:id,text:`📊 Игроков: ${us.length}\nАктивных за 24ч: ${day}\nС покупками: ${us.filter(u=>u.bought&&Object.keys(u.bought).length).length}\nПлатежей: ${D.pay.n}\n₸ ${D.pay.kz||0} · ₽ ${D.pay.ru||0}\nПризовой фонд: ${Math.floor(D.fund)} ₽\nВайп: ${new Date(Date.parse(D.week)+7*864e5).toUTCString()}`})}
 if(id===ADMIN&&m.text==='/top')return tg('sendMessage',{chat_id:id,text:topL().slice(0,10).map((u,i)=>`${i+1}. ${u.name} — ${Math.floor(u.tot)}`).join('\n')||'Пока пусто'});
 if(id===ADMIN&&m.text==='/history')return tg('sendMessage',{chat_id:id,text:D.history.slice(-5).map(h=>h.week+': '+h.top.map(t=>t.name+' ('+t.prize+' ₽)').join(', ')).join('\n')||'Пока пусто'})}
(async()=>{if(!TOKEN)return console.log('BOT_TOKEN не задан: бот выключен');
 if(!BOT_USER){const me=await tg('getMe',{});if(me)BOT_USER=me.username}
 let off=0;for(;;){const r=await tg('getUpdates',{offset:off,timeout:25,allowed_updates:['message','callback_query']});
  if(!r){await sleep(3000);continue}for(const x of r){off=x.update_id+1;handle(x)}}})();
