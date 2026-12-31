'use strict'
const importRow='<label class="row upload">匯入整理結果<input type="file" accept=".json,application/json" onchange="readDelta(this)"><i>›</i></label>'

function exportOptions(){
 const list=pending()
 if(!list.length)return show('匯出待整理資料','<p>目前沒有待整理筆記。</p>')
 show('匯出待整理資料','<p>未整理 '+list.length+' 則</p>'+
 '<label><input type="checkbox" id="includePics" checked>附上圖片與草圖</label>'+
 (people().length?'<label><input type="checkbox" id="includePeople" checked>附上人物記憶（'+people().length+' 人，含別名與備註）</label>':'')+
 '<label><input type="checkbox" id="includeHistory" checked>附上歷史摘要與關聯建議</label>'+
 '<p class="muted">不含金鑰或其他檔案內容。請先檢查私人資訊再分享。</p>'+
 '<div role="alert" id="exportError"></div>'+ok('下載 JSON','exportPending(this)'))
}

// Match the organizer’s recursively sorted, compact UTF-8 JSON.
async function fingerprint(note){
 const json=JSON.stringify(note,(_,v)=>v && typeof v==='object'&&!Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json))
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
async function portable(n,images){
 const copy={...n}
 if(n.file||(!images&&n.pic)){
  copy.originalDigest=await fingerprint(n)
  if(n.file)copy.file={name:n.file.name}
  if(!images){delete copy.pic;delete copy.morePics}
 }
 return copy
}
async function exportPending(button){
 button.disabled=true
 try{
  const images=$('#includePics').checked
  const history=$('#includeHistory').checked?data.history.map(({time,summary,ideas})=>({time,summary,ideas})):[]
  const payload={schema:'jizhe.pending.v1',notes:[],history}
  if($('#includePeople')?.checked)payload.people=people()
  for(const n of pending())payload.notes.push(await portable(n,images))
  if(!button.isConnected)return
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}))
  a.download='記著-待整理-'+day().replaceAll('/','-')+'.json'
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }catch{if(button.isConnected)$('#exportError').textContent='匯出失敗，請取消附圖後重試。'}
 finally{button.disabled=false}
}
function parseDelta(d){
 const ids=new Set(),validText=v=>typeof v==='string'&&v.trim()
 if(!d||!['jizhe.review-delta.v1-draft','jizhe.review-delta.v1'].includes(d.schema)||
  d.status!=='proposed'||!Array.isArray(d.items)||!Array.isArray(d.groups)||
  !d.groups.every(validText)||typeof d.summary!=='string')throw Error()
 return d.items.map(x=>{
  const {id,category,group,title,reason,priority,question='',cleanup=false,related=[],sourceSha256}=x
  if(!Number.isSafeInteger(id)||ids.has(id)||!cats.includes(category)||!d.groups.includes(group)||
   !validText(title)||typeof reason!=='string'||typeof question!=='string'||typeof cleanup!=='boolean'||
   !['normal','low'].includes(priority)||!Array.isArray(related)||!related.every(Number.isSafeInteger)||
   typeof sourceSha256!=='string'||!(/^[a-f0-9]{64}$/).test(sourceSha256))throw Error()
  ids.add(id)
  return {id,category,group,title,reason,priority,question,cleanup,related,sourceSha256}
 })
}

let reviewState
box.addEventListener('close',()=>{reviewState=null})
async function readDelta(input){
 const file=input.files[0]
 if(!file)return
 input.value=''
 show('整理預覽','<p>正在核對原始筆記…</p>')
 const marker=panel.firstChild
 try{
  const d=JSON.parse((await file.text()).replace(/^\uFEFF/,''))
  const incoming=parseDelta(d),rows=[],skipped=[]
  for(const x of incoming){
   const n=get(x.id)
   let why=!n?'找不到原文':n.cat?'已整理':null
   if(!why){
    const matches=await fingerprint(n)===x.sourceSha256 ||
      (n.file&&await fingerprint(await portable(n,true))===x.sourceSha256) ||
      (n.pic&&await fingerprint(await portable(n,false))===x.sourceSha256)
    if(!matches)why='內容已修改'
   }
   if(why)skipped.push(x.title+' · '+why)
   else rows.push({...x,text:n.text,original:JSON.stringify(n)})
  }
  if(!box.open||panel.firstChild!==marker)return
  reviewState={groups:[...new Set(d.groups)],summary:d.summary,rows,skipped,removed:new Set(),checked:new Set()}
  previewDelta()
 }catch{
  if(panel.firstChild===marker)show('無法匯入','<p>請選擇整理助手產生的「整理建議」JSON。完整備份和待整理檔不能直接匯入。原文未變更。</p>'+importRow)
 }
}
function previewDelta(){
 const s=reviewState,visible=s.rows.filter(x=>!s.removed.has(x.id))
 const partial=s.removed.size||s.skipped.length
 const scroll=box.scrollTop
 const opened=new Set([...panel.querySelectorAll('details[open]')].map(el=>el.dataset.key))
 let html='<p class="muted">刪除只移除本次建議，原始筆記與附件都會保留。</p>'
 if(!partial&&s.summary)html+='<p>'+escapeText(s.summary)+'</p>'
 if(s.skipped.length)html+='<details data-key="skips"><summary>已略過 '+s.skipped.length+' 則</summary><p>'+escapeText(s.skipped.join('\n'))+'</p></details>'
 if(s.removed.size)html+='<button onclick="restoreSuggestions()">復原全部刪除（'+s.removed.size+'）</button>'
 if(!visible.length)html+='<p>沒有可套用的建議。</p>'+importRow
 else{
  html+='<div class="batchBar"><label><input id="allSuggestions" type="checkbox">全選</label><button id="deleteSuggestions" onclick="dropSuggestions()">刪除</button></div>'
  for(const [i,g] of s.groups.entries()){
   const list=visible.filter(x=>x.group===g)
   if(!list.length)continue
   const low=list.every(x=>x.priority==='low')
   html+='<details data-key="'+i+'" '+(!low||opened.has(String(i))?'open':'')+'><summary>'+escapeText(g)+'　'+list.length+'</summary>'
   for(const x of list){
    const n=get(x.id)
    html+='<section class="suggestion"><label><input type="checkbox" data-note="'+x.id+'">'+escapeText(x.title)+'</label>'+
     '<div class="muted">'+escapeText(n.date)+(x.cleanup?' · 建議清理':'')+'</div>'+
     '<blockquote>'+(n.pic?preview(n):'')+'<span>'+escapeText(n.text||n.file?.name||'圖片')+'</span></blockquote>'+
     '<p>'+escapeText(x.reason)+'</p>'+(x.question?'<p class="question">'+escapeText(x.question)+'</p>':'')+
     '<select aria-label="分類" data-cat="'+x.id+'">'+cats.map(c=>'<option '+(x.category===c?'selected':'')+'>'+c+'</option>').join('')+'</select></section>'
   }
   html+='</details>'
  }
  html+='<div class="applyBar"><div id="applyError" role="alert"></div>'+ok('確認套用 '+visible.length+' 則','applyDelta(this)')+'</div>'
 }
 show('整理預覽',html)
 box.scrollTop=scroll
 if(!visible.length)return
 const all=$('#allSuggestions'),del=$('#deleteSuggestions'),apply=panel.querySelector('.applyBar button')
 function sync(){
  all.checked=s.checked.size===visible.length
  all.indeterminate=!!s.checked.size&&!all.checked
  del.disabled=!s.checked.size
  del.textContent=s.checked.size?'刪除 '+s.checked.size+' 則':'刪除'
  apply.disabled=!!s.checked.size
  apply.textContent=s.checked.size?'請先刪除或取消勾選':'確認套用 '+visible.length+' 則'
 }
 const inputs=panel.querySelectorAll('[data-note]')
 for(const el of inputs)el.onchange=()=>{
  const id=Number(el.dataset.note)
  if(el.checked)s.checked.add(id);else s.checked.delete(id)
  sync()
 }
 all.onchange=()=>{for(const el of inputs)el.checked=all.checked;s.checked=all.checked?new Set(visible.map(x=>x.id)):new Set();sync()}
 for(const el of panel.querySelectorAll('[data-cat]'))el.onchange=()=>{visible.find(x=>x.id===Number(el.dataset.cat)).category=el.value}
 sync()
}
function dropSuggestions(){
 for(const id of reviewState.checked)reviewState.removed.add(id)
 reviewState.checked.clear()
 previewDelta()
}
function restoreSuggestions(){
 reviewState.removed.clear();reviewState.checked.clear();previewDelta()
}
function applyDelta(button){
 const s=reviewState
 if(!s||s.checked.size||button.disabled)return
 const rows=s.rows.filter(x=>!s.removed.has(x.id))
 if(!rows.length)return
 const items=rows.map(({original,category,...x})=>({...x,cat:category,
  related:x.related.filter(id=>id!==x.id&&!s.removed.has(id)&&get(id))}))
 const entry={time:new Date().toLocaleString('zh-TW'),items,ideas:[],imported:true,
  summary:s.skipped.length||s.removed.size?'已套用 '+items.length+' 則整理建議。':s.summary}
 button.disabled=true
 box.inert=true
 let conflict=false
 const tx=db.transaction('book','readwrite'),store=tx.objectStore('book'),read=store.get('current')
 let updated
 read.onsuccess=()=>{
  updated=read.result
  if(!updated||JSON.stringify(updated.notes)!==JSON.stringify(data.notes)||JSON.stringify(updated.history)!==JSON.stringify(data.history)||
     rows.some(x=>JSON.stringify(get(x.id))!==x.original)){
   conflict=true;tx.abort();return
  }
  const map=new Map(items.map(x=>[x.id,x.cat]))
  for(const n of updated.notes)if(map.has(n.id))n.cat=map.get(n.id)
  updated.history.unshift(entry)
  store.put(updated,'current')
 }
 tx.onabort=()=>{
  box.inert=false;button.disabled=false
  if(button.isConnected)$('#applyError').textContent=conflict?'資料已改變，請重新整理後再匯入。':'儲存失敗，本次未套用。'
 }
 tx.oncomplete=()=>{
  box.inert=false
  for(const item of items)get(item.id).cat=item.cat
  data.history.unshift(entry)
  reviewState=null
  render(false);statusText.textContent='已儲存'
  show('已整理 '+items.length+' 則',row('查看整理結果','detail(0)')+row('瀏覽分類','library()')+ok('回到筆記','box.close()'))
 }
}
function importedDetail(b){
 let html='<p>'+escapeText(b.summary)+'</p>'
 for(const group of new Set(b.items.map(x=>x.group))){
  const list=b.items.filter(x=>x.group===group)
  html+='<details '+(list.every(x=>x.priority==='low')?'':'open')+'><summary>'+escapeText(group)+'　'+list.length+'</summary>'
  for(const x of list){
   html+='<section class="suggestion"><b>'+escapeText(x.title)+'</b> · '+escapeText(x.cat)+'<p>'+escapeText(x.reason)+'</p>'+
    (x.question?'<p class="question">'+escapeText(x.question)+'</p>':'')+
    (get(x.id)?row(x.text||'附件','edit('+x.id+')','原文'):'<p>'+escapeText(x.text)+'</p>')
   for(const id of x.related)if(get(id))html+=row(get(id).text||'附件','edit('+id+')','相關')
   html+='</section>'
  }
  html+='</details>'
 }
 show('整理結果',html+row('所有歷史','historyView()'))
}

// User-confirmed people live outside the original notes and their fingerprints.
const people=()=>data.people||[]
const normalizeName=s=>s.normalize('NFKC').trim().toLowerCase()
const namesOf=p=>[p.name,...p.aliases].map(normalizeName)
const mentions=(text,p)=>namesOf(p).some(name=>normalizeName(text).includes(name))
function matchingPeople(payload){
 const source=[payload.question,...(payload.newNotes||payload.notes||[]).map(n=>n.text),...(payload.history||[]).map(n=>n.text)]
 return people().filter(p=>source.some(t=>t&&mentions(t,p)))
}
function peopleView(){
 show('人物記憶',people().map((p,i)=>row(p.name,'personForm('+i+')',notes.filter(n=>mentions(n.text,p)).length+' 則 ›')).join('')+
 ok('新增人物','personForm()')+
 '<label class="row upload">匯入人物記憶<input type="file" accept=".json,application/json" onchange="readPeople(this)"><i>›</i></label>')
}
function personForm(index=-1){
 const p=people()[index],linked=p?notes.filter(n=>mentions(n.text,p)):[]
 show(p?'修正人物':'新增人物',
 '<label>名字<input id="personName" maxlength="100" placeholder="姓名或暱稱"></label>'+
 '<label>別名<input id="aliases" placeholder="選填，多個用逗號分開"></label>'+
 '<label>備註<textarea id="facts" rows="3" placeholder="選填，記下你確定的關係、喜好或修正"></textarea></label>'+
 '<div id="personError" role="alert"></div>'+ok('儲存','savePerson('+index+')')+
 (p?'<button class="danger" onclick="forgetPerson('+index+')">移除人物記憶</button>':'')+
 (linked.length?'<h3>相關原文　'+linked.length+'</h3>'+linked.map(note).join(''):''))
 $('#personName').value=p?.name||''
 $('#aliases').value=p?.aliases.join('、')||''
 $('#facts').value=p?.facts||''
 if(!p)$('#personName').focus()
}
function personConflict(person,others){
 const names=namesOf(person)
 return !names.every(Boolean)||new Set(names).size!==names.length||others.some(p=>namesOf(p).some(name=>names.includes(name)))
}
function savePerson(index){
 const value={name:$('#personName').value.trim(),aliases:$('#aliases').value.split(/[,，、\n]/).map(s=>s.trim()).filter(Boolean),facts:$('#facts').value.trim()}
 if(!value.name){$('#personError').textContent='請填寫名字。';return}
 if(personConflict(value,people().filter((_,i)=>i!==index))){
  $('#personError').textContent='名字或別名已使用，請檢查是否為同一人。';return
 }
 const list=people().slice()
 list[index<0?list.length:index]=value
 data.people=list;save();peopleView()
}
function forgetPerson(index){
 show('移除人物記憶？','<p>只移除「'+escapeText(people()[index].name)+'」的人物資料，所有原始筆記與歷史都會保留。</p>'+ok('確認移除','data.people.splice('+index+',1);save();peopleView()')+row('取消','peopleView()'))
}
async function readPeople(input){
 const file=input.files[0]
 if(!file)return
 try{
  const d=JSON.parse(await file.text())
  if(!input.isConnected||!box.open)return
  if(!Array.isArray(d.people))throw Error()
  const list=[]
  for(const entry of d.people){
   const {name,aliases=[],facts=''}=entry
   if(typeof name!=='string'||!name.trim()||!Array.isArray(aliases)||!aliases.every(a=>typeof a==='string')||typeof facts!=='string')throw Error()
   const person={name:name.trim(),aliases:aliases.map(a=>a.trim()),facts:facts.trim()}
   if(!personConflict(person,people().concat(list)))list.push(person)
  }
  show('匯入人物記憶',list.map(p=>'<section class="suggestion"><b>'+escapeText(p.name)+'</b><p>'+escapeText(p.aliases.join('、'))+'</p><p>'+escapeText(p.facts)+'</p></section>').join('')+
   '<p class="muted">略過 '+(d.people.length-list.length)+' 筆重複或衝突的姓名，不覆蓋已有修正。</p>'+
   (list.length?ok('確認新增 '+list.length+' 人',''):row('返回人物記憶','peopleView()')))
  if(list.length)panel.querySelector('.primary').onclick=()=>{data.people=people().concat(list);save();peopleView()}
 }catch{if(input.isConnected)show('無法匯入','請選擇含有人物記憶的 JSON。'+row('返回','peopleView()'))}
}
