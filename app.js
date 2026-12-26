
const DEFAULT_PEOPLE=['Arthur','Marcia','Rossano'];
const CATEGORIES=['Transporte','Hospedagem','Alimentação','Compras','Turismo','Outros'];
const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(n)||0);
const fmtDate=s=>s?new Date(s+'T12:00:00').toLocaleDateString('pt-BR'):'';
let expenses=[], people=DEFAULT_PEOPLE.slice(), db, dbReady=false, storageReady=false;
let resolveStorageReady;
const storageReadyPromise=new Promise(resolve=>{resolveStorageReady=resolve;});
const LOCAL_BACKUP_KEY='controle-viagem-local-backup-v1';
function readLocalBackup(){
 try{const x=JSON.parse(localStorage.getItem(LOCAL_BACKUP_KEY)||'null');return x&&Array.isArray(x.expenses)?x:null;}catch(e){return null;}
}
function writeLocalBackup(){
 try{localStorage.setItem(LOCAL_BACKUP_KEY,JSON.stringify({expenses,participants:people,updatedAt:new Date().toISOString()}));return true;}
 catch(e){console.error('Backup local não pôde ser atualizado:',e);return false;}
}
function setAppReady(loadedPeople,loadedExpenses){
 const fallback=readLocalBackup();
 const diskExpenses=Array.isArray(loadedExpenses)?loadedExpenses:[];
 const diskPeople=normalizePeople(loadedPeople);
 const useFallback=(!diskExpenses.length&&!diskPeople.length&&fallback);
 people=normalizePeople(useFallback?fallback.participants:diskPeople);
 if(!people.length) people=DEFAULT_PEOPLE.slice();
 expenses=(useFallback?fallback.expenses:diskExpenses).map(migrateExpense);
 storageReady=true;
 dbReady=!!db;
 resolveStorageReady(dbReady);
 render();
 document.querySelectorAll('#addPerson,#addExpense,#saveTrip').forEach(el=>el.disabled=!dbReady);
 if(!dbReady) showStorageWarning('O armazenamento principal não abriu. O aplicativo está em modo de recuperação: não faça novos lançamentos até restabelecer o armazenamento.');
 else if(useFallback) showStorageWarning('Recuperamos uma cópia local de segurança. Confira os dados e exporte um backup JSON.');
}
function showStorageWarning(message){
 let box=document.getElementById('storageWarning');
 if(!box){box=document.createElement('div');box.id='storageWarning';box.className='notice';const main=document.querySelector('main');main.prepend(box);}
 box.textContent=message;box.style.display='block';
}
// v13: eleva a versão para forçar onupgradeneeded em bancos antigos que
// foram criados sem a object store 'data'. Não apaga os dados existentes.
const dbReq=indexedDB.open('controle-viagem-db',4);
dbReq.onupgradeneeded=()=>{const d=dbReq.result;if(!d.objectStoreNames.contains('data'))d.createObjectStore('data');};
dbReq.onsuccess=()=>{db=dbReq.result;db.onversionchange=()=>db.close();try{const tx=db.transaction('data','readonly'),store=tx.objectStore('data'),er=store.get('expenses'),pr=store.get('participants');let loaded=0;const ready=()=>{if(++loaded===2)setAppReady(pr.result,er.result);};er.onsuccess=ready;pr.onsuccess=ready;tx.onerror=()=>{if(!storageReady)setAppReady(null,null);};}catch(err){console.error(err);setAppReady(null,null);}};
dbReq.onerror=()=>{console.error(dbReq.error);setAppReady(null,null);alert('Não foi possível abrir o armazenamento local. Os dados não foram apagados. Não faça novos lançamentos até recuperar o acesso ao armazenamento.');};
dbReq.onblocked=()=>showStorageWarning('O banco local está ocupado por outra aba. Feche outras abas do aplicativo e reabra esta tela.');
document.querySelectorAll('#addPerson,#addExpense,#saveTrip').forEach(el=>el.disabled=true);
function migrateName(n){return ({'Eu':'Arthur','Minha mãe':'Marcia','Minha mae':'Marcia'}[n]||n||'');}
function migrateExpense(e){return {...e,payer:migrateName(e.payer),people:(Array.isArray(e.people)?e.people:[]).map(migrateName)};}
function persist(){
 if(!db||!dbReady){showStorageWarning('Não foi possível confirmar a gravação. O banco local está indisponível; não continue cadastrando dados.');return false;}
 const backupOk=writeLocalBackup();
 try{
  const tx=db.transaction('data','readwrite');tx.objectStore('data').put(expenses,'expenses');tx.objectStore('data').put(people,'participants');
  tx.oncomplete=()=>{writeLocalBackup();};tx.onerror=()=>{console.error('Falha ao salvar dados:',tx.error);showStorageWarning('Falha ao gravar no banco local. Exporte o backup se possível e não feche esta página.');};
  return backupOk;
 }catch(e){console.error('Falha ao salvar dados:',e);showStorageWarning('Falha ao salvar. Não feche esta página.');return false;}
}
function persistPeople(){return persist();}
function total(){return expenses.reduce((s,e)=>s+(Number(e.brl)||0),0)}
function share(p){return expenses.reduce((s,e)=>s+(e.people.includes(p)?(Number(e.brl)||0)/Math.max(e.people.length,1):0),0)}
function paid(p){return expenses.filter(e=>e.payer===p).reduce((s,e)=>s+(Number(e.brl)||0),0)}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function normalizePeople(list){
 const out=[], seen=new Set();
 (Array.isArray(list)?list:[]).forEach(raw=>{
   const name=String(raw??'').trim();
   if(!name)return;
   const key=name.toLocaleLowerCase('pt-BR');
   if(!seen.has(key)){seen.add(key);out.push(name);}
 });
 return out;
}
function renderPeopleControls(){
 people=normalizePeople(people);
 const header=document.getElementById('headerPeople');
 if(header) header.textContent=dbReady?(people.length?people.join(' · '):'Nenhum participante cadastrado'):'Carregando participantes…';
 const payer=document.getElementById('payer');
 if(payer){const old=payer.value;payer.innerHTML=people.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join('');if(people.includes(old))payer.value=old;}
 const whoList=document.getElementById('whoList');
 if(whoList) whoList.innerHTML=people.map((p,i)=>`<label><input type="checkbox" name="who" value="${esc(p)}" ${i===0?'checked':''}> ${esc(p)}</label>`).join('');
 const list=document.getElementById('participantList');
 if(list){
   list.replaceChildren();
   if(!people.length){list.innerHTML='<p class="muted">Nenhum participante cadastrado.</p>';}
   people.forEach((p,i)=>{
     const row=document.createElement('div');row.className='personrow participant-row';
     const input=document.createElement('input');input.type='text';input.setAttribute('aria-label','Nome do participante');input.dataset.personIndex=String(i);input.value=p;
     const save=document.createElement('button');save.type='button';save.className='secondary';save.textContent='Salvar';save.dataset.savePerson=String(i);
     const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='Remover';remove.dataset.removePerson=String(i);
     save.addEventListener('click',()=>renamePerson(i));remove.addEventListener('click',()=>removePerson(i));
     row.append(input,save,remove);list.append(row);
   });
 }
}
function render(){
 renderPeopleControls();
 const trip=JSON.parse(localStorage.getItem('trip-settings')||'{}');document.getElementById('tripName').textContent=trip.name||'Japão 2027';document.getElementById('tripDates').textContent=(trip.start?new Date(trip.start+'T12:00:00').toLocaleDateString('pt-BR'):'16/02/2027')+' – '+(trip.end?new Date(trip.end+'T12:00:00').toLocaleDateString('pt-BR'):'02/03/2027');
 document.getElementById('tripNameInput').value=trip.name||'Japão 2027';document.getElementById('tripStart').value=trip.start||'2027-02-16';document.getElementById('tripEnd').value=trip.end||'2027-03-02';
 document.getElementById('total').textContent=money(total());
 document.getElementById('perPerson').textContent=money(people.length?total()/people.length:0);document.getElementById('donutTotal').textContent=total().toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
 document.getElementById('peopleCards').innerHTML=people.map((p,i)=>`<div class="personcard"><b>${esc(p)}</b><strong>${money(share(p))}</strong><div class="muted">Parte atribuída</div><div class="muted">Pagou ${money(paid(p))}</div></div>`).join('')||'<div class="muted">Cadastre participantes nas Configurações.</div>';
 let palette=['#35aef5','#21d58d','#f5b942','#ed68b1','#a77af5','#bac7d2'];let cats=CATEGORIES.map(c=>({c,v:expenses.filter(e=>e.category===c).reduce((s,e)=>s+(Number(e.brl)||0),0)})).filter(x=>x.v>0);let acc=0,stops=cats.map((x,i)=>{let a=total()?x.v/total()*100:0,from=acc;acc+=a;return `${palette[i%palette.length]} ${from}% ${acc}%`}).join(',');document.getElementById('categoryDonut').style.background=cats.length?`conic-gradient(${stops})`:'conic-gradient(#29465b 0 100%)';document.getElementById('categories').innerHTML=cats.length?cats.map((x,i)=>`<div class="legend-row"><i class="legend-dot" style="background:${palette[i%palette.length]}"></i><span>${esc(x.c)}</span><b>${Math.round(x.v/total()*100)}%</b></div>`).join(''):'<span class="muted">Sem despesas</span>';
 const item=e=>`<div class="expense"><div class="row"><b>${esc(e.description)}</b><b>${money(e.brl)}</b></div><div class="muted">${fmtDate(e.date)} · ${esc(e.category)} · Pagou: ${esc(e.payer)}</div><div class="muted">Participantes: ${e.people.map(esc).join(', ')} · Original: ${esc(e.amount)} ${esc(e.currency)} · Cotação: ${esc(e.rate)}</div>${e.notes?`<div class="muted">${esc(e.notes)}</div>`:''}${e.receipt?`<button type="button" class="secondary receipt-open" onclick="viewReceipt('${esc(e.id)}')">Ver comprovante</button>`:''}<div class="no-print"><button class="danger" onclick="removeExpense('${esc(e.id)}')">Excluir</button></div></div>`;
 document.getElementById('recent').innerHTML=expenses.slice(-2).reverse().map(item).join('')||'Nenhuma despesa registrada.';
 const filtered=expenses.filter(e=>(document.getElementById('filterCategory').value==='Todas'||e.category===document.getElementById('filterCategory').value)&&(`${e.description} ${e.payer}`).toLowerCase().includes(document.getElementById('search').value.toLowerCase()));
 document.getElementById('historyList').innerHTML=filtered.slice().reverse().map(item).join('')||'<p class="muted">Nenhuma despesa encontrada.</p>';
 let bal=people.map(p=>({p,v:paid(p)-share(p)}));document.getElementById('balances').innerHTML=bal.map(x=>`<div class="person row"><span>${esc(x.p)}</span><b style="color:${x.v>=0?'#4de0a9':'#ff9999'}">${x.v>=0?'Recebe ':'Deve '}${money(Math.abs(x.v))}</b></div>`).join('')||'<p class="muted">Cadastre participantes para visualizar os acertos.</p>';
 // Calcula transferências a partir do saldo líquido de cada viajante.
 // Saldo negativo = deve; saldo positivo = tem a receber.
 let debt=bal.filter(x=>x.v<-.005).map(x=>({p:x.p,v:-x.v}));
 let cred=bal.filter(x=>x.v>.005).map(x=>({p:x.p,v:x.v}));
 const moves=[];let di=0,ci=0;
 while(di<debt.length&&ci<cred.length){
   const value=Math.min(debt[di].v,cred[ci].v);
   if(value>.005)moves.push({from:debt[di].p,to:cred[ci].p,value});
   debt[di].v-=value;cred[ci].v-=value;
   if(debt[di].v<.005)di++;
   if(cred[ci].v<.005)ci++;
 }
 const transferHtml=moves.map(m=>`<div class="personrow settlement-transfer"><span><b>${esc(m.from)}</b><span class="muted"> deve pagar </span><b>${esc(m.to)}</b></span><strong>${money(m.value)}</strong></div>`).join('')||'<p class="muted">Nenhum acerto pendente. Todos estão equilibrados.</p>';
 const dashboard=document.getElementById('dashboardSettlements');
 const detail=document.getElementById('settlements');
 if(dashboard)dashboard.innerHTML=transferHtml;
 if(detail)detail.innerHTML=transferHtml;
 renderReports();
}
function renamePerson(i){let input=document.querySelector(`[data-person-index="${i}"]`),old=people[i],name=input?.value.trim();if(!name){alert('Informe um nome.');return}if(people.some((p,j)=>j!==i&&p.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR')===name.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR'))){alert('Já existe um participante com esse nome.');return}people[i]=name;expenses=expenses.map(e=>({...e,payer:e.payer===old?name:e.payer,people:(e.people||[]).map(p=>p===old?name:p)}));persist();render();}
function removePerson(i){let name=people[i];if(!confirm(`Remover ${name} da lista atual? Os lançamentos antigos continuarão preservados com esse nome.`))return;people.splice(i,1);persistPeople();render();}
document.getElementById('saveTrip').onclick=()=>{let t={name:document.getElementById('tripNameInput').value.trim()||'Minha viagem',start:document.getElementById('tripStart').value,end:document.getElementById('tripEnd').value};localStorage.setItem('trip-settings',JSON.stringify(t));render();alert('Dados da viagem salvos.');};
document.getElementById('addPerson').onclick=()=>{let input=document.getElementById('newPerson'),name=input.value.trim();if(!name)return alert('Digite o nome da pessoa.');if(people.some(p=>p.toLocaleLowerCase()===name.toLocaleLowerCase()))return alert('Esse participante já está cadastrado.');people.push(name);input.value='';persistPeople();render();};
function removeExpense(id){if(confirm('Excluir esta despesa?')){expenses=expenses.filter(e=>e.id!==id);persist();render();}}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tabs button,.bottom-nav button').forEach(x=>x.classList.toggle('active',x.dataset.tab===b.dataset.tab));document.querySelectorAll('.panel').forEach(x=>x.classList.remove('active'));document.getElementById(b.dataset.tab).classList.add('active');window.scrollTo({top:0,behavior:'smooth'});});
const form=document.getElementById('expenseForm');form.date.value=new Date().toISOString().slice(0,10);
function preview(){document.getElementById('preview').textContent=money((+form.amount.value||0)*(+form.rate.value||0))}
form.amount.oninput=form.rate.oninput=preview;form.currency.onchange=()=>{if(form.currency.value==='BRL')form.rate.value=1;preview()};
form.onsubmit=async ev=>{ev.preventDefault();let fd=new FormData(form),who=fd.getAll('who');if(!people.length){alert('Cadastre pelo menos um participante nas Configurações.');return}if(!who.length){alert('Selecione pelo menos um participante.');return}let file=form.receipt.files[0],receipt='';if(file){receipt=await new Promise(resolve=>{let r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(file)})}let amount=+fd.get('amount'),rate=+fd.get('rate');expenses.push({id:crypto.randomUUID(),description:fd.get('description'),amount,currency:fd.get('currency'),rate,brl:amount*rate,date:fd.get('date'),category:fd.get('category'),payer:fd.get('payer'),people:who,notes:fd.get('notes'),receipt});persist();form.reset();form.date.value=new Date().toISOString().slice(0,10);form.rate.value=1;renderPeopleControls();preview();render();document.querySelector('[data-tab="painel"]').click();};
document.getElementById('filterCategory').onchange=render;document.getElementById('search').oninput=render;
function viewReceipt(id){const item=expenses.find(e=>e.id===id);if(!item||!item.receipt)return;const viewer=document.getElementById('receiptViewer'),img=document.getElementById('receiptImage');img.src=item.receipt;viewer.hidden=false;document.body.style.overflow='hidden';}
function closeReceipt(){const viewer=document.getElementById('receiptViewer'),img=document.getElementById('receiptImage');viewer.hidden=true;img.removeAttribute('src');document.body.style.overflow='';}
function categoryPerPerson(){const referencePerson='Arthur';let out={};CATEGORIES.forEach(c=>out[c]=0);expenses.forEach(e=>{const participants=Array.isArray(e.people)?e.people:[];if(participants.includes(referencePerson)){const n=Math.max(participants.length,1);out[e.category]=(out[e.category]||0)+(Number(e.brl)||0)/n;}});return out;}
function renderReports(){
 const commonHeader=`<div class="reporthero"><h2>Controle de Viagem</h2><p>Relatório financeiro da viagem</p><p>${people.map(esc).join(' · ')||'Participantes não cadastrados'}</p></div>`;
 const personRows=people.map(p=>`<tr><td>${esc(p)}</td><td class="num">${money(share(p))}</td><td class="num">${money(paid(p))}</td></tr>`).join('');
 const categoryRows=CATEGORIES.map(c=>{let val=expenses.filter(e=>e.category===c).reduce((s,e)=>s+(Number(e.brl)||0),0);return val?`<tr><td>${c}</td><td class="num">${money(val)}</td></tr>`:''}).join('');
 const detailRows=expenses.map(e=>`<tr><td>${fmtDate(e.date)}</td><td>${esc(e.description)}</td><td>${esc(e.category)}</td><td>${esc(e.payer)}</td><td class="num">${money(e.brl)}</td></tr>`).join('');
 document.getElementById('reportComplete').innerHTML=`${commonHeader}<h3>Resumo financeiro</h3><div class="reporttotal">Total da viagem: ${money(total())}</div><h3>Despesas por participante</h3><table><thead><tr><th>Participante</th><th class="num">Parte atribuída</th><th class="num">Total pago</th></tr></thead><tbody>${personRows}</tbody></table><h3>Despesas por categoria</h3><table><thead><tr><th>Categoria</th><th class="num">Total</th></tr></thead><tbody>${categoryRows||'<tr><td colspan="2">Sem despesas registradas.</td></tr>'}</tbody></table><h3>Acertos</h3><table><thead><tr><th>Participante</th><th class="num">Saldo</th></tr></thead><tbody>${people.map(p=>{let v=paid(p)-share(p);return `<tr><td>${esc(p)}</td><td class="num">${v>=0?'Recebe ':'Deve '}${money(Math.abs(v))}</td></tr>`}).join('')}</tbody></table><h3>Lançamentos</h3><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pagador</th><th class="num">Valor</th></tr></thead><tbody>${detailRows||'<tr><td colspan="5">Sem despesas.</td></tr>'}</tbody></table><p class="reportfoot">Valores convertidos para reais conforme as cotações informadas em cada lançamento.</p>`;
 const cp=categoryPerPerson(),totalPer=Object.values(cp).reduce((a,b)=>a+b,0);
 const ppRows=CATEGORIES.map(c=>`<tr><td>${c}</td><td class="num">${money(cp[c]||0)}</td></tr>`).join('');
 document.getElementById('reportPerPerson').innerHTML=`<div class="reporthero"><h2>Orçamento estimado</h2><p>Custo individual de referência</p><p>Calculado pela soma das parcelas das despesas atribuídas a Arthur</p></div><div class="reporttotal">Custo total estimado por pessoa<br>${money(totalPer)}</div><h3>Custos por categoria · por pessoa</h3><table><thead><tr><th>Categoria</th><th class="num">Custo estimado</th></tr></thead><tbody>${ppRows}</tbody><tfoot><tr><td>Total por pessoa</td><td class="num">${money(totalPer)}</td></tr></tfoot></table><p class="reportfoot">Cálculo baseado no custo individual de Arthur: em cada despesa em que Arthur participa, considera-se sua parcela, dividindo o valor pelo número de participantes daquela despesa.</p>`;
}
document.getElementById('reportType').onchange=e=>{let pp=e.target.value==='perperson';document.getElementById('reportComplete').style.display=pp?'none':'block';document.getElementById('reportPerPerson').style.display=pp?'block':'none';};
function buildPrintableReport(){
 const pp=document.getElementById('reportType').value==='perperson';
 const node=document.getElementById(pp?'reportPerPerson':'reportComplete');
 const title=pp?'Orçamento estimado por pessoa':'Relatório financeiro da viagem';
 const css=`<style>
 @page{size:auto;margin:14mm}
 *{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#18283a;margin:0;background:#fff}
 h2{font-size:22px}h3{font-size:15px;margin:18px 0 8px}
 .report{display:block!important;color:#18283a!important;background:#fff!important;padding:0!important;margin:0!important}
 .reporthero{background:#12364f!important;color:white!important;padding:18px;border-radius:10px;margin-bottom:16px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 .reporthero h2,.reporthero p{color:white!important;margin:4px 0}
 .reporttotal{background:#e5f8f0!important;color:#075b43!important;border:1px solid #0ab783;padding:14px;border-radius:9px;font-size:20px;font-weight:bold;margin:12px 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 table{width:100%;border-collapse:collapse;margin:8px 0 14px;page-break-inside:auto}
 tr{page-break-inside:avoid}th{background:#14364f!important;color:white!important;text-align:left;padding:8px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 td{padding:7px;border-bottom:1px solid #dce5ed;color:#24384a}td.num,th.num{text-align:right}
 .reportfoot{font-size:10px;color:#63788b;margin-top:15px}.savehint{font:12px Arial,sans-serif;color:#345;padding:10px 12px;background:#eef5fa;border:1px solid #cbd9e5;border-radius:8px;margin-bottom:12px}@media print{.savehint{display:none}}
 #storageWarning{position:relative;margin:10px 13px;border-color:#d49a35;background:#4a3517;color:#ffe2a4}
@media print{body{background:#fff!important}.report{display:block!important;visibility:visible!important}}
</style>`;
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${css}</head><body>${node.outerHTML}<div class="savehint">No iPhone: na visualização de impressão, abra o menu de compartilhamento e escolha <b>Salvar em Arquivos</b>. A página permanecerá aberta para você concluir o salvamento.</div><script>window.addEventListener('load',()=>{setTimeout(()=>{window.focus();window.print();},700)});<\/script></body></html>`;
}
document.getElementById('printReport').addEventListener('click',()=>{
 const doc=buildPrintableReport();
 const win=window.open('','_blank');
 if(!win){alert('O Safari bloqueou a janela de impressão. Abra o site no Safari e permita pop-ups para este endereço, depois tente novamente.');return;}
 win.document.open();win.document.write(doc);win.document.close();
});
document.getElementById('exportCsv').onclick=()=>{let rows=[['Descrição','Data','Categoria','Valor original','Moeda','Cotação BRL','Valor BRL','Pagador','Participantes','Observações'],...expenses.map(e=>[e.description,e.date,e.category,e.amount,e.currency,e.rate,e.brl,e.payer,e.people.join(' + '),e.notes])];let csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');download(new Blob([csv],{type:'text/csv;charset=utf-8'}),'controle-viagem.csv')};
document.getElementById('backup').onclick=()=>{const payload={expenses,participants:people,updatedAt:new Date().toISOString()};download(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),'backup-controle-viagem.json');};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.target='_blank';a.rel='noopener';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},60000)}
document.getElementById('restore').onclick=()=>document.getElementById('restoreFile').click();
document.getElementById('restoreFile').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const data=JSON.parse(await file.text());
  if(Array.isArray(data)){
   expenses=data.map(migrateExpense);
  }else if(data&&Array.isArray(data.expenses)){
   expenses=data.expenses.map(migrateExpense);
   if(Array.isArray(data.participants))people=normalizePeople(data.participants);
  }else throw new Error('Formato de backup inválido');
  // Aguarda a leitura inicial do banco para impedir que setAppReady sobrescreva
  // os dados recém-importados com uma lista vazia.
  const ready=storageReady?dbReady:await storageReadyPromise;
  if(!ready||!db){
   writeLocalBackup();
   render();
   showStorageWarning('O backup foi carregado nesta tela, mas o banco local não está disponível. Não atualize nem feche o aplicativo. Exporte o JSON e tente novamente quando o armazenamento estiver disponível.');
   alert('Os dados foram carregados, mas não foi possível confirmar a gravação permanente.');
   return;
  }
  const tx=db.transaction('data','readwrite');
  const store=tx.objectStore('data');
  store.put(expenses,'expenses');
  store.put(people,'participants');
  await new Promise((resolve,reject)=>{
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error||new Error('Falha ao gravar no banco local'));
   tx.onabort=()=>reject(tx.error||new Error('Gravação cancelada'));
  });
  writeLocalBackup();
  render();
  alert('Backup importado e salvo neste dispositivo.');
 }catch(err){
  console.error('Erro ao importar backup:',err);
  alert('Não foi possível importar e salvar o backup. O arquivo original não foi alterado. '+(err?.message||''));
 }finally{e.target.value='';}
};
document.getElementById('clear').onclick=()=>{if(confirm('Apagar permanentemente todas as despesas deste dispositivo?')){expenses=[];persist();render()}};
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js?v=14'));
