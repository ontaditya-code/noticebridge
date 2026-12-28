const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let state={text:'',conf:null,busy:false};

/* ---------- Accessibility Studio ---------- */
const root=document.documentElement;
$('fs').oninput=e=>{root.style.setProperty('--fs',e.target.value/100);$('fsO').textContent=e.target.value+'%'};
$('lh').oninput=e=>{root.style.setProperty('--lh',e.target.value);$('lhO').textContent=e.target.value};
$('hc').onchange=e=>root.classList.toggle('hc',e.target.checked);
$('dys').onchange=e=>root.classList.toggle('dys',e.target.checked);
$('rate').oninput=e=>$('rateO').textContent=(+e.target.value).toFixed(1)+'×';
$('trust').onchange=e=>document.querySelectorAll('.ev').forEach(n=>n.hidden=!e.target.checked);

/* ---------- Upload ---------- */
const drop=$('drop'),file=$('file');
const OK=['image/jpeg','image/png','image/webp'];
function showErr(m){const e=$('err');e.textContent=m;e.style.display=m?'block':'none'}
drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();file.click()}});
['dragenter','dragover'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over')}));
['dragleave','drop'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over')}));
drop.addEventListener('drop',e=>handleFile(e.dataTransfer.files[0]));
file.onchange=()=>{handleFile(file.files[0]);file.value=''};
$('sample').onclick=$('heroSample').onclick=loadSample;
$('clear').onclick=()=>{stopTTS();state.text='';$('preview').innerHTML='';$('results').style.display='none';$('prog').style.display='none';showErr('')};

function loadSample(){
  if(state.busy)return;showErr('');
  const [h,...r]=SAMPLE.split('\n');
  $('preview').innerHTML='<div class="paper" role="img" aria-label="Sample school circular"><b>'+esc(h)+'</b>'+esc(r.join('\n'))+'</div><p style="color:var(--mut);margin:8px 0 0">Preloaded sample notice. Its text is built in, so no OCR is needed.</p>';
  state.conf=null;analyzeAndShow(SAMPLE);
  $('workspace').scrollIntoView();
}
async function handleFile(f){
  showErr('');
  if(!f){return}
  if(!OK.includes(f.type)){showErr('“'+f.name+'” is not a supported image. Choose a JPG, JPEG, PNG or WEBP file.');return}
  if(state.busy)return;
  const url=URL.createObjectURL(f);
  if(state.url)URL.revokeObjectURL(state.url);state.url=url;
  $('preview').innerHTML='<img src="'+url+'" alt="Preview of the uploaded notice">';
  if(typeof Tesseract==='undefined'){showErr('The OCR library could not be loaded. Check your internet connection and reload the page. (The sample notice still works.)');return}
  state.busy=true;$('results').style.display='none';
  const p=$('prog'),bar=$('bar');p.style.display='block';bar.value=0;$('progTxt').textContent='Preparing the reader…';
  try{
    const res=await Tesseract.recognize(f,'eng',{logger:m=>{
      const nice={'loading tesseract core':'Loading reader','initializing tesseract':'Starting reader','loading language traineddata':'Loading English language data','initializing api':'Starting reader','recognizing text':'Reading the notice'}[m.status]||m.status;
      $('progTxt').textContent=nice+(typeof m.progress==='number'?' — '+Math.round(m.progress*100)+'%':'');
      if(m.status==='recognizing text')bar.value=Math.round(m.progress*100);
    }});
    const t=(res.data.text||'').trim();
    if(t.replace(/\s/g,'').length<20){throw new Error('NOREAD')}
    state.conf=res.data.confidence;analyzeAndShow(t);
  }catch(err){
    if(/Worker/i.test(err.message||'')){showErr('This preview blocks the background worker that OCR needs. Download index.html and open it directly in your browser (double-click the file), then upload again. The sample notice works here.');return}
    showErr(err.message==='NOREAD'?'No readable text was found. Try a sharper, well-lit photo taken straight on, with the whole notice in frame.':'Reading failed: '+(err.message||'unknown error')+'. Check your connection (the reader downloads language data on first use) and try again.');
  }finally{state.busy=false;p.style.display='none'}
}

/* ---------- Rendering ---------- */
function factHTML(f){
  return '<li class="fact"><div class="fh"><span class="tag">'+esc(f.label)+'</span><span class="fv">'+esc(f.value)+'</span></div>'+
  '<div class="ev"'+($('trust').checked?'':' hidden')+'><small>Source evidence</small><blockquote>“'+esc(f.ev)+'”</blockquote>'+
  (f.flag?'<div class="flag" role="note">Check this: '+esc(f.flag)+'</div>':'<div class="okv">Found word for word in the notice</div>')+'</div>'+
  '<button class="link" data-ev="'+esc(f.ev)+'">Find in original text</button></li>';
}
function list(id,arr,none){$(id).innerHTML=arr.length?arr.map(factHTML).join(''):'<li class="empty">'+none+'</li>'}
function analyzeAndShow(text){
  state.text=text;const m=analyze(text,state.conf);state.model=m;
  $('about').textContent=m.subject?simple(m.subject):'No subject line was found. See the key points below.';
  $('sum').innerHTML=m.key.length?m.key.slice(0,6).map(s=>'<li>'+esc(simple(s))+'</li>').join(''):'<li class="empty">No dates, fees, times or instructions were found in this text.</li>';
  list('dates',m.dates,'No dates were found in this notice.');
  list('misc',m.misc,'No fees, times or places were found in this notice.');
  list('rules',m.rules,'No instructions were found in this notice.');
  $('check').innerHTML=m.checks.length?m.checks.map((c,i)=>'<div class="chk"><input type="checkbox" id="c'+i+'"><div><label for="c'+i+'" class="t">'+esc(c.t)+'</label><details><summary>Source evidence</summary><div class="ev"><blockquote>“'+esc(c.ev)+'”</blockquote></div></details></div></div>').join(''):'<p class="empty">Nothing in this notice needs an action.</p>';
  $('orig').textContent=text;
  $('ics').hidden=!calendarFile(m.dates);
  const w=$('ocrWarn');
  if(state.conf!==null&&state.conf<80){w.style.display='block';w.textContent='OCR confidence is '+Math.round(state.conf)+'%. Some words may be misread, so compare details with the original image.'}else w.style.display='none';
  const r=$('results');r.style.display='block';r.scrollIntoView();r.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-ev]');if(!b)return;
  const o=$('orig'),words=b.dataset.ev.split(/\s+/).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const mt=new RegExp(words.join('\\s+')).exec(state.text);
  if(!mt){alert_('Could not locate this sentence exactly in the original text.');return}
  const t=state.text;o.innerHTML=esc(t.slice(0,mt.index))+'<mark id="hit">'+esc(mt[0])+'</mark>'+esc(t.slice(mt.index+mt[0].length));
  const h=$('hit');h.scrollIntoView({block:'center'});o.focus();
});
function alert_(m){const w=$('ocrWarn');w.style.display='block';w.textContent=m}

/* ---------- Calendar ---------- */
$('ics').onclick=()=>{
  const url=URL.createObjectURL(new Blob([calendarFile(state.model.dates)],{type:'text/calendar'}));
  Object.assign(document.createElement('a'),{href:url,download:'notice-dates.ics'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};

/* ---------- Text to speech ---------- */
const synth=window.speechSynthesis;
function briefingText(){
  const m=state.model;if(!m)return'';
  const L=['Notice briefing.'];
  if(m.subject)L.push('This notice is about: '+simple(m.subject)+'.');
  if(m.dates.length)L.push('Important dates. '+m.dates.map(d=>d.label+': '+d.value+'.').join(' '));
  const fees=m.misc.filter(x=>x.label==='Fee');if(fees.length)L.push('Fees. '+fees.map(x=>x.value+'.').join(' '));
  if(m.rules.length)L.push('Instructions. '+m.rules.map(r=>r.value.replace(/\.?$/,'.')).join(' '));
  if(m.dates.some(d=>d.flag))L.push('Please note: some details are flagged to check with the school.');
  return L.join(' ');
}
function stopTTS(){if(synth)synth.cancel()}
if(!synth){['play','pause','resume','stop'].forEach(i=>$(i).disabled=true);$('play').title='Speech is not supported in this browser'}
else{
  $('play').onclick=()=>{
    const t=briefingText();if(!t)return;synth.cancel();
    (t.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[t]).forEach(c=>{const u=new SpeechSynthesisUtterance(c.trim());u.rate=+$('rate').value;u.lang='en';synth.speak(u)});
  };
  $('pause').onclick=()=>synth.pause();
  $('resume').onclick=()=>synth.resume();
  $('stop').onclick=stopTTS;
  window.addEventListener('beforeunload',stopTTS);
}
