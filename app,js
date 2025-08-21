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
  if(p.type==='video'){
    const vid = h('video',{class:'video', playsinline:'', muted:'', controls:'', src:p.videoUrl});
    const io = new IntersectionObserver(entries=>{
      entries.forEach(e=>{ if(e.isIntersecting){ vid.play().catch(()=>{}); } else { vid.pause(); } });
    }, {threshold:.6});
    // observeは次フレームで
    setTimeout(()=> io.observe(vid), 0);
    content = h('div',{class:'video-wrap'}, vid);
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
    return;
  }
  state.posts.forEach(p => feed.appendChild(renderPost(p)));
}

/* ====== 初期化 & イベント ====== */
document.addEventListener('DOMContentLoaded', ()=>{
  // URL ?user=foo で開いたら適用（デモ用途）
  const params = new URLSearchParams(location.search);
  if(params.get('user')) setUser(params.get('user'));

  // 種類の切替
  $('#postType').addEventListener('change', e=>{
    const v = e.target.value;
    $('#videoFields').classList.toggle('hidden', v!=='video');
    $('#textFields').classList.toggle('hidden', v!=='text');
  });

  // 投稿
  $('#createBtn').addEventListener('click', ()=>{
    if(needUser()) return;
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

  // Export
  $('#exportBtn').addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(state, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'gamelink_export.json';
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  });

  // Import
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

  // サンプル投入
  $('#seedBtn').addEventListener('click', ()=>{
    if(!state.currentUser) setUser('Kouta');
    const samples = [
      {type:'video', videoUrl:'https://www.w3schools.com/html/mov_bbb.mp4', game:'VALORANT', tags:'#デュオ募集', note:'夜22時〜', user:'Aki'},
      {type:'text', text:'LoL初心者です。サポ専。楽しくできる方！', game:'LoL', tags:'#初心者歓迎', note:'VC可', user:'Mina'},
      {type:'video', videoUrl:'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', game:'APEX', tags:'#ランク', note:'カジュアルもOK', user:'Tomo'}
    ];
    samples.reverse().forEach(s=>{
      state.posts.unshift({
        id: uid(), type:s.type, videoUrl:s.videoUrl||'', text:s.text||'',
        user: s.user, game:s.game||'', tags:s.tags||'', note:s.note||'',
        createdAt: Date.now()-Math.floor(Math.random()*3600_000),
        likes:[], sourceId:null
      });
    });
    save(); render();
  });

  render();
});
