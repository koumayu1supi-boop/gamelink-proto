/* ====== 状態（LocalStorage） ====== */
const LS_KEY = 'gamelink_state_v1';
const defaultState = { currentUser:'', posts:[], talkRequests:[], matches:[] };
let state = load();

function clone(o){ return JSON.parse(JSON.stringify(o)); }
function load(){
  try { return JSON.parse(localStorage.getItem(LS_KEY)) || clone(defaultState); }
  catch(e){ return clone(defaultState); }
}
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
  const d=Date.now()-ts, m=Math.floor(d/60000), h=Math.floor(m/60), day=Math.floor(h/24);
  return day>0?`${day}日前`:h>0?`${h}時間前`:m>0?`${m}分前`:'たった今';
}
function needUser(){
  if(!state.currentUser){
    alert('まずユーザー名を保存してください');
    $('#usernameInput').focus();
    return true;
  }
  return false;
}
function isFormTarget(el){ return !!(el.closest && el.closest('input,textarea,select,button,dialog')); }

/* ===== メディアURLの分類（直リンク or YouTube 埋め込み） ===== */
function classifyMedia(raw) {
  try {
    const u = new URL(raw, location.href);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();

    // 直リンク動画（mp4/webm/ogg）
    if (/\.(mp4|webm|ogg|ogv)(\?.*)?$/.test(path)) {
      if (location.protocol === 'https:' && u.protocol === 'http:') {
        return { type: 'blocked', reason: 'mixed', href: u.href };
      }
      return { type: 'file', href: u.href };
    }

    // YouTube（watch / youtu.be / shorts を embed に変換）
    const isYt = /(^|\.)youtube\.com$/.test(host) || /(^|\.)youtu\.be$/.test(host);
    if (isYt) {
      let id = '';
      if (host.includes('youtu.be')) {
        id = u.pathname.split('/')[1] || '';
      } else if (u.searchParams.get('v')) {
        id = u.searchParams.get('v');
      } else if (path.startsWith('/shorts/')) {
        id = path.split('/')[2] || '';
      } else if (path.startsWith('/embed/')) {
        id = path.split('/')[2] || '';
      }
      if (id) {
        return {
          type: 'youtube',
          src: `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`
        };
      }
    }

    return { type: 'unknown', href: u.href };
  } catch {
    return { type: 'unknown', href: raw };
  }
}

/* ====== ユーザー ====== */
function setUser(name){
  state.currentUser = (name||'').trim();
  save();
  $('#usernameInput').value = state.currentUser;
  render();
}

/* ====== 投稿CRUD ====== */
function addPost(o){
  const p = {
    id: uid(),
    type: o.type,
    videoUrl: o.videoUrl || '',
    text: o.text || '',
    user: state.currentUser || '匿名',
    game: o.game || '',
    tags: o.tags || '',
    note: o.note || '',
    createdAt: Date.now(),
    likes: [],
    sourceId: o.sourceId || null
  };
  state.posts.unshift(p); save(); render();
}
function toggleLike(pid){
  if(needUser()) return;
  const p = state.posts.find(x=>x.id===pid); if(!p) return;
  const i = p.likes.indexOf(state.currentUser);
  if(i>=0) p.likes.splice(i,1); else p.likes.push(state.currentUser);
  save(); rerenderPost(pid);
}
function repost(pid){
  if(needUser()) return;
  const s = state.posts.find(x=>x.id===pid); if(!s) return;
  addPost({ type:s.type, videoUrl:s.videoUrl, text:s.text, game:s.game, tags:s.tags, note:`Repost by ${state.currentUser}`, sourceId:s.id });
}
function requestTalk(other){
  if(needUser()) return;
  if(other===state.currentUser){ alert('自分の投稿には送れません'); return; }
  const opp = state.talkRequests.some(r=> r.from===other && r.to===state.currentUser);
  if(!state.talkRequests.some(r=> r.from===state.currentUser && r.to===other)){
    state.talkRequests.push({from:state.currentUser, to:other, at:Date.now()});
  }
  if(opp){
    const exists = state.matches.some(m => (m.a===state.currentUser&&m.b===other)||(m.a===other&&m.b===state.currentUser));
    if(!exists) state.matches.push({a:state.currentUser, b:other, at:Date.now()});
    save(); render(); alert('🎉 マッチ成立！「マッチ一覧」を確認してください');
  } else {
    save(); alert('送信しました。相手も押すとマッチします');
  }
}

/* ====== ダイアログ ====== */
function openLikes(pid){
  const p = state.posts.find(x=>x.id===pid); if(!p) return;
  const list = $('#likesList'); list.innerHTML = '';
  if(p.likes.length===0){
    list.appendChild(h('div',{class:'note'}, 'まだ誰もいいねしていません。'));
  } else {
    p.likes.forEach(name => list.appendChild(h('div',{class:'row'}, avatar(name), h('div',{}, name))));
  }
  $('#likesDialog').showModal();
}
function openMatches(){
  const box = $('#matchList'); box.innerHTML = '';
  if(state.matches.length===0){
    box.appendChild(h('div',{class:'note'}, 'まだマッチはありません。'));
  } else {
    state.matches.sort((a,b)=>b.at-a.at).forEach(m=>{
      box.appendChild(
        h('div',{class:'row'},
          avatar(m.a), h('div',{}, m.a),
          h('div',{class:'note'}, ' ↔ '),
          avatar(m.b), h('div',{}, m.b),
          h('div',{class:'spacer'}), h('span',{class:'pill'}, new Date(m.at).toLocaleString())
        )
      );
    });
  }
  $('#matchDialog').showModal();
}

/* ====== レンダリング ====== */
function renderPost(p){
  const head = h('div',{class:'post-head'},
    avatar(p.user),
    h('div',{}, h('div',{class:'user'}, p.user), h('div',{class:'time'}, `${p.game||'No game'}・${timeAgo(p.createdAt)}`)),
    h('div',{class:'spacer'}),
    h('span',{class:'pill'}, p.tags || '')
  );

  let content;
  if (p.type === 'video') {
    const info = classifyMedia(p.videoUrl);
    let node;

    if (info.type === 'file') {
      // 直リンク動画: <video> 再生
      const vid = h('video', { class: 'video', playsinline: '', muted: '', controls: '', src: info.href });
      const io = new IntersectionObserver(entries => {
        entries.forEach(e => { if (e.isIntersecting) { vid.play().catch(()=>{}); } else { vid.pause(); } });
      }, { threshold: .6, root: $('#feed') });
      setTimeout(() => io.observe(vid), 0);
      node = vid;
    } else if (info.type === 'youtube') {
      // YouTube 埋め込み
      node = h('iframe', {
        class: 'video',
        src: info.src,
        title: 'YouTube video',
        allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
        referrerpolicy: 'no-referrer-when-downgrade',
        allowfullscreen: ''
      });
    } else if (info.type === 'blocked' && info.reason === 'mixed') {
      node = h('div', { class: 'text-box' },
        'このURLは http なので https ページではブロックされます。https の動画URLを使うか、YouTube 埋め込みにしてください。 ',
        h('a', { href: info.href, target: '_blank', rel: 'noopener' }, '外部で開く')
      );
    } else {
      node = h('div', { class: 'text-box' },
        'このURLは <video> で再生できない形式（ページURL/HLS 等）の可能性があります。直リンクの mp4/webm を使うか、YouTube のURLを貼ってください（自動で埋め込みに切替）。 ',
        h('a', { href: info.href, target: '_blank', rel: 'noopener' }, '外部で開く')
      );
    }
    content = h('div', { class: 'video-wrap' }, node);
  } else {
    content = h('div',{class:'text-wrap'}, h('div',{class:'text-box'}, p.text || '(テキストなし)'));
  }

  const likesChips = h('div',{},
    ...(p.likes.slice(0,8).map(name => h('span',{class:'chip'}, '♥ ', name))),
    p.likes.length>8 ? h('span',{class:'chip'}, `+${p.likes.length-8}`) : null
  );

  const actions = h('div',{class:'actions'},
    h('button',{onclick:()=>toggleLike(p.id)}, `♥ いいね（${p.likes.length}）`),
    h('button',{onclick:()=>openLikes(p.id)}, '👀 誰がいいね？'),
    h('button',{onclick:()=>repost(p.id)}, '🔁 リポスト'),
    h('button',{onclick:()=>requestTalk(p.user)}, '💬 話したい'),
    h('div',{class:'spacer'}),
    p.sourceId ? h('span',{class:'note'}, `Repost: ${p.sourceId}`) : null
  );

  const card = h('div',{class:'card'}, head, content);
  return h('article',{class:'post','data-post':p.id}, card, h('div',{class:'actions'}, likesChips), actions);
}

function rerenderPost(pid){
  const i = state.posts.findIndex(x=>x.id===pid); if(i<0) return;
  const old = document.querySelector(`[data-post="${pid}"]`);
  if(old) old.replaceWith(renderPost(state.posts[i]));
}

function render(){
  $('#usernameInput').value = state.currentUser || '';
  const feed = $('#feed'); feed.innerHTML = '';
  if(state.posts.length===0){
    feed.appendChild(
      h('article',{class:'post'},
        h('div',{class:'card'}, h('div',{class:'note'}, '投稿がありません。上のフォームから作成、または「サンプル投入」を押してください。'))
      )
    );
    ensurePageObserver(); // ページャ（空でも初期化）
    return;
  }
  state.posts.forEach(p => feed.appendChild(renderPost(p)));
  ensurePageObserver();
}

/* ====== TikTok風 ページング（1スワイプ=1枚送り） ====== */
let pageIO = null;          // 現在のページを検出するIntersectionObserver
let currentIndex = 0;       // 表示中の.postのインデックス
let pageLock = false;       // 連打防止

function getPosts(){ return Array.from($('#feed').querySelectorAll('.post')); }
function clamp(n,min,max){ return Math.max(min, Math.min(max, n)); }

function goTo(index){
  const posts = getPosts(); if(posts.length===0) return;
  const i = clamp(index, 0, posts.length-1);
  pageLock = true;
  posts[i].scrollIntoView({behavior:'smooth', block:'start'});
  setTimeout(()=>{ pageLock=false; }, 420);
}

function ensurePageObserver(){
  if(pageIO) pageIO.disconnect();
  const feed = $('#feed');
  const posts = getPosts();
  // しきい値60%で「今」見ているカードを更新
  pageIO = new IntersectionObserver(entries=>{
    // 最も比率の高い要素を採用
    const visible = entries
      .filter(e=>e.isIntersecting)
      .sort((a,b)=>b.intersectionRatio - a.intersectionRatio)[0];
    if(visible){
      currentIndex = posts.indexOf(visible.target);
    }
  }, {root:feed, threshold:[0.0,0.6,1.0]});
  posts.forEach(el=> pageIO.observe(el));
}

/* ====== 初期化 & 永続イベント（1回だけ登録） ====== */
document.addEventListener('DOMContentLoaded', ()=>{
  const params = new URLSearchParams(location.search);
  if(params.get('user')) setUser(params.get('user'));

  // 種類の切替
  $('#postType').addEventListener('change', e=>{
    const v = e.target.value;
    $('#videoFields').classList.toggle('hidden', v!=='video');
    $('#textFields').classList.toggle('hidden', v!=='text');
  });

  // 投稿（ユーザー名未設定でも匿名で通す）
  $('#createBtn').addEventListener('click', ()=>{
    if(!state.currentUser){
      setUser('匿名-' + Math.random().toString(36).slice(2,6));
      alert('ユーザー名が未設定だったため、仮の名前「' + state.currentUser + '」で投稿します（右上から後で変更OK）');
    }
    const type = $('#postType').value;
    const game = $('#gameInput').value.trim();
    const tags = $('#tagsInput').value.trim();
    const note = $('#noteInput').value.trim();
    if(type==='video'){
      const url = $('#videoUrl').value.trim();
      if(!url){ alert('動画URLを入力してください'); return; }
      addPost({type:'video', videoUrl:url, game, tags, note});
    }else{
      const text = $('#textContent').value.trim();
      if(!text){ alert('テキスト内容を入力してください'); return; }
      addPost({type:'text', text, game, tags, note});
    }
    // フォーム初期化
    $('#videoUrl').value=''; $('#textContent').value=''; $('#tagsInput').value=''; $('#noteInput').value='';
  });

  // ユーザー保存
  $('#saveUserBtn').addEventListener('click', ()=>{
    const name = $('#usernameInput').value.trim();
    if(!name){ alert('ユーザー名を入力してください'); return; }
    setUser(name);
  });

  // Export / Import
  $('#exportBtn').addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(state, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'gamelink_export.json';
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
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
          state = obj; save(); render(); alert('インポートしました');
        }catch(err){ alert('読み込みに失敗：'+err.message); }
      };
      fr.readAsText(file);
    };
    inp.click();
  });

  // モーダル
  $('#likesClose').addEventListener('click', ()=> $('#likesDialog').close());
  $('#matchClose').addEventListener('click', ()=> $('#matchDialog').close());
  $('#matchBtn').addEventListener('click', openMatches);

  /* === TikTok風：スワイプ/ホイール/キーで1枚送り === */
  const feed = $('#feed');

  // マウスホイール（1操作=1ページ）
  feed.addEventListener('wheel', (e)=>{
    if(pageLock) { e.preventDefault(); return; }
    if(isFormTarget(e.target)) return; // 入力欄は素通し
    const dy = e.deltaY;
    if(Math.abs(dy) < 25) return; // 微小は無視
    e.preventDefault();
    if(dy > 0) goTo(currentIndex+1); else goTo(currentIndex-1);
  }, {passive:false});

  // タッチ（上スワイプ=次、下=前）
  let touchStartY = null;
  feed.addEventListener('touchstart', (e)=>{
    if(isFormTarget(e.target)) return;
    touchStartY = e.touches[0].clientY;
  }, {passive:true});
  feed.addEventListener('touchend', (e)=>{
    if(touchStartY==null || isFormTarget(e.target)) return;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartY = null;
    const TH = 50; // スワイプ判定しきい値
    if(Math.abs(dy) > TH){
      if(dy < 0) goTo(currentIndex+1); else goTo(currentIndex-1);
    }
  }, {passive:true});

  // キーボード（j/↓/PgDn:次、k/↑/PgUp:前）
  document.addEventListener('keydown', (e)=>{
    if(isFormTarget(e.target)) return;
    if(['ArrowDown','PageDown','j','J'].includes(e.key)){ e.preventDefault(); goTo(currentIndex+1); }
    if(['ArrowUp','PageUp','k','K'].includes(e.key)){ e.preventDefault(); goTo(currentIndex-1); }
  });

  render();
});
