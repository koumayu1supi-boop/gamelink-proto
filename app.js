/* ========== 設定（Firebaseを使うならここを埋める） ========== */
const FIREBASE_CONFIG = {
  // 下記を Firebase コンソール > プロジェクト設定 > SDK設定 からコピペ
  apiKey: "",
  authDomain: "",
  projectId: "",
};
// ===============================================================

/* ====== 状態（LocalStorage） ====== */
const LS_KEY = 'gamelink_state_v2';
const defaultState = { currentUser:'', posts:[], talkRequests:[], matches:[], space:'public', cloud:false };
let state = load();

function clone(o){ return JSON.parse(JSON.stringify(o)); }
function load(){ try { return JSON.parse(localStorage.getItem(LS_KEY)) || clone(defaultState); } catch(e){ return clone(defaultState); } }
function save(){ localStorage.setItem(LS_KEY, JSON.stringify(state)); }

/* ====== 便利関数 ====== */
const $ = (s, r=document)=> r.querySelector(s);
function h(tag, attrs={}, ...kids){
  const el = document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(k==='class') el.className=v;
    else if(k.startsWith('on') && typeof v==='function') el.addEventListener(k.slice(2), v);
    else if(k==='html') el.innerHTML=v;
    else el.setAttribute(k,v);
  }
  for(const k of kids){ if(k==null) continue; el.appendChild(typeof k==='string'?document.createTextNode(k):k); }
  return el;
}
function uid(){ return 'p'+Math.random().toString(36).slice(2,9); }
function avatar(name){ return h('div',{class:'avatar'}, (name||'?').slice(0,2).toUpperCase()); }
function timeAgo(ts){
  const d=Date.now() - (ts || 0), m=Math.floor(d/60000), h=Math.floor(m/60), day=Math.floor(h/24);
  return !ts ? '' : day>0?`${day}日前`:h>0?`${h}時間前`:m>0?`${m}分前`:'たった今';
}
function needUser(){
  if(!state.currentUser){
    setUser('匿名-' + Math.random().toString(36).slice(2,6));
    alert('ユーザー名が未設定だったため、仮の名前「' + state.currentUser + '」で投稿します（右上から後で変更OK）');
  }
  return false;
}

/* ===== メディアURLの分類（直リンク or YouTube 埋め込み） ===== */
function classifyMedia(raw) {
  try {
    const u = new URL(raw, location.href);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();
    if (/\.(mp4|webm|ogg|ogv)(\?.*)?$/.test(path)) {
      if (location.protocol === 'https:' && u.protocol === 'http:') return { type:'blocked', reason:'mixed', href:u.href };
      return { type:'file', href:u.href };
    }
    const isYt = /(^|\.)youtube\.com$/.test(host) || /(^|\.)youtu\.be$/.test(host);
    if (isYt) {
      let id = '';
      if (host.includes('youtu.be')) id = u.pathname.split('/')[1] || '';
      else if (u.searchParams.get('v')) id = u.searchParams.get('v');
      else if (path.startsWith('/shorts/')) id = path.split('/')[2] || '';
      else if (path.startsWith('/embed/')) id = path.split('/')[2] || '';
      if (id) return { type:'youtube', src:`https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&playsinline=1` };
    }
    return { type:'unknown', href:u.href };
  } catch { return { type:'unknown', href:raw }; }
}

/* ====== UI: ヘッダー高さをCSS変数に反映（1画面=1投稿のため） ====== */
function updateHeaderHeight(){
  const hh = $('#appHeader')?.offsetHeight || 64;
  document.documentElement.style.setProperty('--header-h', hh + 'px');
}

/* ====== Local & Cloud ストレージ切替 ====== */
let db = null;       // Firestore
let unsubFeed = null;

function cloudAvailable(){ return FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey; }

function initCloud(){
  if(!cloudAvailable()){ alert('Firebase設定が未入力です。app.js の FIREBASE_CONFIG を埋めてください。'); $('#cloudToggle').checked=false; state.cloud=false; save(); return; }
  if(!firebase.apps.length){ firebase.initializeApp(FIREBASE_CONFIG); }
  db = firebase.firestore();
}

async function cloudAddPost(p){
  await db.collection('posts').add({
    ...p,
    space: state.space,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
}
async function cloudToggleLike(postId){
  // likes は display name の配列
  const me = state.currentUser;
  const ref = db.collection('posts').doc(postId);
  const snap = await ref.get();
  if(!snap.exists) return;
  const data = snap.data();
  const has = (data.likes||[]).includes(me);
  await ref.update({
    likes: has ? firebase.firestore.FieldValue.arrayRemove(me)
               : firebase.firestore.FieldValue.arrayUnion(me)
  });
}
async function cloudRepost(post){
  const {id, ...rest} = post;
  await cloudAddPost({ ...rest, sourceId: id, user: state.currentUser || '匿名' });
}
async function cloudRequestTalk(other){
  const now = firebase.firestore.FieldValue.serverTimestamp();
  // 自分→相手を登録
  await db.collection('talk_requests').add({ from:state.currentUser, to:other, at:now, space:state.space });
  // 相手→自分があるか確認
  const q = await db.collection('talk_requests')
    .where('space','==',state.space).where('from','==',other).where('to','==',state.currentUser).limit(1).get();
  if(!q.empty){
    await db.collection('matches').add({ a:state.currentUser, b:other, at:now, space:state.space });
    alert('🎉 マッチ成立！「マッチ一覧」を確認してください');
  } else {
    alert('送信しました。相手も押すとマッチします');
  }
}
async function cloudOpenMatches(){
  const box = $('#matchList'); box.innerHTML='';
  const me = state.currentUser;
  const q = await db.collection('matches')
    .where('space','==',state.space)
    .where('a','in',[me]).get().catch(()=>null);
  const q2 = await db.collection('matches')
    .where('space','==',state.space)
    .where('b','in',[me]).get().catch(()=>null);

  const docs = [...(q?.docs||[]), ...(q2?.docs||[])];
  if(docs.length===0){ box.appendChild(h('div',{class:'note'},'まだマッチはありません。')); $('#matchDialog').showModal(); return; }
  docs.sort((a,b)=> (b.data().at?.seconds||0)-(a.data().at?.seconds||0))
      .forEach(d=>{
        const m=d.data();
        box.appendChild(
          h('div',{class:'row'},
            avatar(m.a), h('div',{}, m.a),
            h('div',{class:'note'},' ↔ '),
            avatar(m.b), h('div',{}, m.b),
            h('div',{class:'spacer'}),
            h('span',{class:'pill'}, m.at?.toDate?.().toLocaleString() || '')
          )
        );
      });
  $('#matchDialog').showModal();
}

/* ====== Local 処理（従来） ====== */
function localAddPost(obj){
  const post = {
    id: uid(), type: obj.type, videoUrl: obj.videoUrl || '', text: obj.text || '',
    user: state.currentUser || '匿名', game: obj.game || '', tags: obj.tags || '', note: obj.note || '',
    createdAt: Date.now(), likes: [], sourceId: obj.sourceId || null
  };
  state.posts.unshift(post); save(); render();
}
function localToggleLike(pid){
  const p = state.posts.find(x=>x.id===pid); if(!p) return;
  const i = p.likes.indexOf(state.currentUser);
  if(i>=0) p.likes.splice(i,1); else p.likes.push(state.currentUser);
  save(); rerenderPost(pid);
}
function localRepost(pid){
  const s = state.posts.find(x=>x.id===pid); if(!s) return;
  localAddPost({ type:s.type, videoUrl:s.videoUrl, text:s.text, game:s.game, tags:s.tags, note:`Repost by ${state.currentUser}`, sourceId:s.id });
}
function localRequestTalk(other){
  const opp = state.talkRequests.some(r=> r.from===other && r.to===state.currentUser);
  if(!state.talkRequests.some(r=> r.from===state.currentUser && r.to===other)){
    state.talkRequests.push({from:state.currentUser, to:other, at:Date.now(), space:state.space});
  }
  if(opp){
    const exists = state.matches.some(m => (m.a===state.currentUser&&m.b===other)||(m.a===other&&m.b===state.currentUser));
    if(!exists) state.matches.push({a:state.currentUser, b:other, at:Date.now(), space:state.space});
    save(); render(); alert('🎉 マッチ成立！「マッチ一覧」を確認してください');
  } else { save(); alert('送信しました。相手も押すとマッチします'); }
}
function localOpenMatches(){
  const box = $('#matchList'); box.innerHTML='';
  const mine = state.matches.filter(m=> m.space===state.space && (m.a===state.currentUser||m.b===state.currentUser))
               .sort((a,b)=> b.at-a.at);
  if(mine.length===0){ box.appendChild(h('div',{class:'note'},'まだマッチはありません。')); $('#matchDialog').showModal(); return; }
  mine.forEach(m=>{
    box.appendChild(h('div',{class:'row'},
      avatar(m.a), h('div',{}, m.a),
      h('div',{class:'note'},' ↔ '),
      avatar(m.b), h('div',{}, m.b),
      h('div',{class:'spacer'}), h('span',{class:'pill'}, new Date(m.at).toLocaleString())
    ));
  });
  $('#matchDialog').showModal();
}

/* ====== 共通インターフェース ====== */
async function addPost(o){ needUser(); if(state.cloud){ await cloudAddPost(packPostForCloud(o)); } else { localAddPost(o); } }
function packPostForCloud(o){ return { type:o.type, videoUrl:o.videoUrl||'', text:o.text||'', user:state.currentUser||'匿名', game:o.game||'', tags:o.tags||'', note:o.note||'', likes:[], sourceId:o.sourceId||null }; }
async function toggleLike(pid,isCloudId=false){ if(state.cloud){ await cloudToggleLike(pid); } else { localToggleLike(pid); } }
async function repost(pidOrObj){
  if(state.cloud){
    // cloudでは pid=cloudDocId が来るので先に取得
    const doc = await db.collection('posts').doc(pidOrObj).get();
    if(doc.exists){ await cloudRepost({ id:doc.id, ...doc.data() }); }
  } else { localRepost(pidOrObj); }
}
async function requestTalk(user){ if(state.cloud){ await cloudRequestTalk(user); } else { localRequestTalk(user); } }
function openMatches(){ if(state.cloud){ cloudOpenMatches(); } else { localOpenMatches(); } }

/* ====== フィード購読（Cloud/Local） ====== */
function subscribeFeed(){
  if(unsubFeed){ unsubFeed(); unsubFeed=null; }
  if(state.cloud){
    unsubFeed = db.collection('posts').where('space','==',state.space).orderBy('createdAt','desc')
      .onSnapshot(snap=>{
        const arr = [];
        snap.forEach(d=>{
          const x = d.data();
          arr.push({
            id: d.id,                   // cloudではdocIdをidに使う
            type:x.type, videoUrl:x.videoUrl||'', text:x.text||'',
            user:x.user||'匿名', game:x.game||'', tags:x.tags||'', note:x.note||'',
            createdAt: x.createdAt?.toMillis?.() || Date.now(),
            likes: x.likes || [],
            sourceId: x.sourceId || null,
            _cloud: true
          });
        });
        state.posts = arr; save(); render();
      });
  } else {
    // Localは都度 render でOK
    render();
  }
}

/* ====== レンダリング ====== */
function renderPost(p){
  const head = h('div',{class:'post-head'},
    avatar(p.user),
    h('div',{}, h('div',{class:'user'}, p.user), h('div',{class:'time'}, `${p.game||'No game'}・${timeAgo(p.createdAt)}`)),
    h('div',{class:'spacer'}),
    h('span',{class:'pill'}, p.tags || '')
  );

  // コンテンツ（動画/埋め込み/テキスト）を“高さ1fr枠”に中央配置
  let node;
  if (p.type === 'video') {
    const info = classifyMedia(p.videoUrl);
    if (info.type === 'file') {
      const vid = h('video', { class:'video', playsinline:'', muted:'', controls:'', src:info.href });
      const io = new IntersectionObserver(entries=>{
        entries.forEach(e=>{ if(e.isIntersecting){ vid.play().catch(()=>{}); } else { vid.pause(); } });
      }, {threshold:.6, root:$('#feed')});
      setTimeout(()=> io.observe(vid), 0);
      node = vid;
    } else if (info.type === 'youtube') {
      node = h('iframe', {
        class:'iframe', src:info.src, title:'YouTube',
        allow:'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
        referrerpolicy:'no-referrer-when-downgrade', allowfullscreen:''
      });
    } else if (info.type==='blocked' && info.reason==='mixed') {
      node = h('div',{class:'text-box'}, 'http 動画は https ページでブロックされます。https の直リンクまたはYouTubeを使用してください。');
    } else {
      node = h('div',{class:'text-box'}, '再生不可のURL形式です。直リンク mp4/webm か YouTube を指定してください。');
    }
  } else {
    node = h('div',{class:'text-box'}, p.text || '(テキストなし)');
  }

  const content = h('div',{class:'content'}, h('div',{class:'media'}, node));

  const likesChips = h('div',{},
    ...(p.likes.slice(0,6).map(name => h('span',{class:'chip'}, '♥ ', name))),
    p.likes.length>6 ? h('span',{class:'chip'}, `+${p.likes.length-6}`) : null
  );

  const actions = h('div',{class:'actions'},
    h('button',{onclick:()=>toggleLike(p.id, !!p._cloud)}, `♥ いいね（${p.likes.length}）`),
    h('button',{onclick:()=>openLikes(p.id)}, '👀 誰がいいね？'),
    h('button',{onclick:()=>repost(p.id)}, '🔁 リポスト'),
    h('button',{onclick:()=>requestTalk(p.user)}, '💬 話したい'),
    h('div',{class:'spacer'}),
    p.sourceId ? h('span',{class:'note'}, `Repost: ${p.sourceId}`) : null
  );

  return h('article',{class:'post','data-post':p.id},
    head,
    content,
    h('div',{class:'actions'}, likesChips),
    actions
  );
}

function rerenderPost(pid){
  const i = state.posts.findIndex(x=>x.id===pid); if(i<0) return;
  const old = document.querySelector(`[data-post="${pid}"]`);
  if(old) old.replaceWith(renderPost(state.posts[i]));
}

function render(){
  $('#usernameInput').value = state.currentUser || '';
  $('#spaceInput').value = state.space || 'public';
  $('#cloudToggle').checked = !!state.cloud;

  const feed = $('#feed'); feed.innerHTML = '';
  if(state.posts.length===0){
    feed.appendChild(
      h('article',{class:'post'}, h('div',{class:'post-head'}, h('div',{class:'note'},'上のフォームから作成、または「サンプル投入」を押してください。')),
        h('div',{class:'content'}, h('div',{class:'media'}, h('div',{class:'text-box'},'投稿がありません。'))),
        h('div',{class:'actions'}, h('span',{class:'note'}, state.cloud?'Cloud同期中':'ローカル保存中'))
      )
    );
    ensurePageObserver();
    return;
  }
  state.posts.forEach(p => feed.appendChild(renderPost(p)));
  ensurePageObserver();
}

/* ====== TikTok風 ページング（1スワイプ=1カード） ====== */
let pageIO = null, currentIndex = 0, pageLock = false;
function getPosts(){ return Array.from($('#feed').querySelectorAll('.post')); }
function clamp(n,min,max){ return Math.max(min, Math.min(max, n)); }
function goTo(index){
  const posts = getPosts(); if(posts.length===0) return;
  const i = clamp(index, 0, posts.length-1);
  pageLock = true;
  posts[i].scrollIntoView({behavior:'smooth', block:'start'});
  setTimeout(()=>{ pageLock=false; }, 380);
}
function ensurePageObserver(){
  if(pageIO) pageIO.disconnect();
  const feed = $('#feed');
  const posts = getPosts();
  pageIO = new IntersectionObserver(entries=>{
    const visible = entries.filter(e=>e.isIntersecting).sort((a,b)=>b.intersectionRatio - a.intersectionRatio)[0];
    if(visible){ currentIndex = posts.indexOf(visible.target); }
  }, {root:feed, threshold:[0.0,0.6,1.0]});
  posts.forEach(el=> pageIO.observe(el));
}

/* ====== 初期化 & イベント ====== */
document.addEventListener('DOMContentLoaded', ()=>{
  updateHeaderHeight();
  window.addEventListener('resize', updateHeaderHeight);

  const params = new URLSearchParams(location.search);
  if(params.get('user')) setUser(params.get('user'));

  // UIイベント
  $('#postType').addEventListener('change', e=>{
    const v = e.target.value;
    $('#videoFields').classList.toggle('hidden', v!=='video');
    $('#textFields').classList.toggle('hidden', v!=='text');
  });

  $('#createBtn').addEventListener('click', async ()=>{
    needUser();
    const type = $('#postType').value;
    const game = $('#gameInput').value.trim();
    const tags = $('#tagsInput').value.trim();
    const note = $('#noteInput').value.trim();
    if(type==='video'){
      const url = $('#videoUrl').value.trim();
      if(!url){ alert('動画URLを入力してください'); return; }
      await addPost({type:'video', videoUrl:url, game, tags, note});
    } else {
      const text = $('#textContent').value.trim();
      if(!text){ alert('テキスト内容を入力してください'); return; }
      await addPost({type:'text', text, game, tags, note});
    }
    $('#videoUrl').value=''; $('#textContent').value=''; $('#tagsInput').value=''; $('#noteInput').value='';
  });

  $('#saveUserBtn').addEventListener('click', ()=>{
    const name = $('#usernameInput').value.trim();
    if(!name){ alert('ユーザー名を入力してください'); return; }
    setUser(name);
  });

  $('#exportBtn').addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(state, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='gamelink_export.json';
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });

  $('#importBtn').addEventListener('click', ()=>{
    const inp = document.createElement('input'); inp.type='file'; inp.accept='application/json';
    inp.onchange = (e)=>{
      const file = e.target.files[0]; if(!file) return;
      const fr = new FileReader();
      fr.onload = ()=>{
        try{
          const obj = JSON.parse(fr.result);
          if(!obj.posts || !Array.isArray(obj.posts)) throw new Error('形式が不正');
          state = obj; save(); subscribeFeed(); alert('インポートしました');
        }catch(err){ alert('読み込みに失敗：'+err.message); }
      };
      fr.readAsText(file);
    };
    inp.click();
  });

  $('#likesClose').addEventListener('click', ()=> $('#likesDialog').close());
  $('#matchClose').addEventListener('click', ()=> $('#matchDialog').close());
  $('#matchBtn').addEventListener('click', openMatches);

  // Cloud トグル & スペースコード
  $('#cloudToggle').addEventListener('change', ()=>{
    const on = $('#cloudToggle').checked;
    state.cloud = on;
    if(on){ initCloud(); }
    save(); subscribeFeed();
  });
  $('#spaceInput').addEventListener('change', ()=>{
    state.space = $('#spaceInput').value.trim() || 'public';
    save(); subscribeFeed();
  });

  // サンプル投入（Cloud時はCloudへ、Local時はLocalへ）
  $('#seedBtn').addEventListener('click', async ()=>{
    if(!state.currentUser) setUser('Kouta');
    const samples = [
      {type:'video', videoUrl:'https://www.w3schools.com/html/mov_bbb.mp4', game:'VALORANT', tags:'#デュオ募集', note:'夜22時〜', text:''},
      {type:'text',  text:'LoL初心者です。サポ専。楽しくできる方！', game:'LoL', tags:'#初心者歓迎', note:'VC可'},
      {type:'video', videoUrl:'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', game:'APEX', tags:'#ランク', note:'カジュアルOK', text:''}
    ];
    for(const s of samples){ await addPost(s); }
  });

  // スワイプ/ホイール/キーで1枚送り
  const feed = $('#feed');
  feed.addEventListener('wheel', (e)=>{
    if(Math.abs(e.deltaY) < 25) return;
    e.preventDefault();
    if(e.deltaY>0) goTo(currentIndex+1); else goTo(currentIndex-1);
  }, {passive:false});
  let touchY=null;
  feed.addEventListener('touchstart', e=>{ touchY=e.touches[0].clientY; }, {passive:true});
  feed.addEventListener('touchend', e=>{
    if(touchY==null) return;
    const dy = e.changedTouches[0].clientY - touchY; touchY=null;
    if(Math.abs(dy)>50){ if(dy<0) goTo(currentIndex+1); else goTo(currentIndex-1); }
  }, {passive:true});
  document.addEventListener('keydown', e=>{
    if(['ArrowDown','PageDown','j','J'].includes(e.key)){ e.preventDefault(); goTo(currentIndex+1); }
    if(['ArrowUp','PageUp','k','K'].includes(e.key)){ e.preventDefault(); goTo(currentIndex-1); }
  });

  // 初期レンダリング
  $('#cloudToggle').checked = !!state.cloud;
  if(state.cloud){ initCloud(); }
  subscribeFeed();
});

/* ============ ユーティリティ（ユーザー/いいね一覧/他） ============ */
function setUser(name){ state.currentUser=(name||'').trim(); save(); $('#usernameInput').value=state.currentUser; render(); }
function openLikes(pid){
  const isCloud = state.cloud;
  const p = state.posts.find(x=>x.id===pid); if(!p){ return; }
  const list = $('#likesList'); list.innerHTML='';
  (p.likes||[]).forEach(name=> list.appendChild(h('div',{class:'row'}, avatar(name), h('div',{}, name))));
  if((p.likes||[]).length===0) list.appendChild(h('div',{class:'note'},'まだ誰もいいねしていません。'));
  $('#likesDialog').showModal();
}
