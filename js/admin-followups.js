(() => {
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statuses=['Belum diperiksa','Sedang diperiksa','Jalan sudah diperbaiki','Jalan sedang diperbaiki','Belum diperbaiki','Tidak sesuai dengan yang dilaporkan','Kerusakan tidak ditemukan'];
let activeId=null,busy=false;
async function mount(){
 const root=document.getElementById('report-detail'),save=document.getElementById('save-status');
 if(!root||!save||root.dataset.followupMounted==='1')return;
 const card=document.createElement('section');card.dataset.followupPanel='1';
 card.innerHTML='<hr style="border:0;border-top:1px solid #edf1f5;margin:22px 0"><h3 style="font-size:17px;margin:0 0 12px">Tindak lanjut dan tanggapan petugas</h3>'+
 '<label class="muted-text" for="followup-status">Status tindak lanjut</label><select id="followup-status" style="width:100%;padding:11px;border:1px solid var(--bd);border-radius:10px;margin:6px 0 12px">'+statuses.map(x=>'<option>'+x+'</option>').join('')+'</select>'+
 '<label class="muted-text" for="followup-note">Hasil pengecekan lapangan / tanggapan</label><textarea class="admin-note" id="followup-note" maxlength="2000" placeholder="Jelaskan hasil pengecekan dan tindak lanjut di lapangan..."></textarea>'+
 '<label class="muted-text" for="followup-photos">Foto dokumentasi (maksimal 8 foto, JPG/PNG/WEBP, 5 MB/foto)</label><input id="followup-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple style="display:block;width:100%;margin:8px 0 12px">'+
 '<label class="muted-text" for="followup-date">Tanggal pengecekan</label><input id="followup-date" type="datetime-local" style="display:block;width:100%;padding:10px;border:1px solid var(--bd);border-radius:10px;margin:6px 0 12px">'+
 '<div class="admin-actions"><button class="button button-primary" id="save-followup">Simpan tanggapan petugas</button></div>'+
 '<h3 style="font-size:15px;margin:22px 0 8px">Riwayat tindak lanjut</h3><ol class="history-list" id="followup-history"><li>Memuat riwayat...</li></ol>';
 root.appendChild(card);root.dataset.followupMounted='1';
 const id=window.__safeRoadSelectedReportId;
 activeId=id;
 document.getElementById('followup-date').value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById('save-followup').addEventListener('click',async()=>{
  if(busy)return;const note=document.getElementById('followup-note').value.trim(),files=Array.from(document.getElementById('followup-photos').files||[]);
  if(!note){alert('Hasil pengecekan lapangan wajib diisi.');return}
  const btn=document.getElementById('save-followup');busy=true;btn.disabled=true;btn.textContent='Menyimpan…';
  try{await SafeRoadStore.addReportFollowup(activeId,{status:document.getElementById('followup-status').value,note,inspectionAt:new Date(document.getElementById('followup-date').value).toISOString()},files);document.getElementById('followup-note').value='';document.getElementById('followup-photos').value='';await renderHistory(activeId);alert('Tanggapan petugas berhasil disimpan.')}
  catch(e){alert('Gagal menyimpan tanggapan: '+e.message)}
  finally{busy=false;btn.disabled=false;btn.textContent='Simpan tanggapan petugas'}
 });
 await renderHistory(id);
}
async function renderHistory(id){
 const el=document.getElementById('followup-history');if(!el||!id)return;
 try{const rows=await SafeRoadStore.getReportFollowups(id);const html=await Promise.all(rows.map(async f=>{const urls=await Promise.all((f.photo_paths||[]).map(p=>SafeRoadStore.getFollowupPhotoUrl(p)));return '<li><b>'+esc(f.status)+'</b> · '+new Date(f.inspection_at||f.created_at).toLocaleString('id-ID')+'<br>'+esc(f.note)+(urls.length?'<div class="followup-photos">'+urls.map(u=>'<img src="'+u+'" alt="Foto dokumentasi petugas">').join('')+'</div>':'')+'</li>'}));el.innerHTML=html.join('')||'<li>Belum ada tindak lanjut.</li>'}
 catch(e){el.textContent='Riwayat tindak lanjut gagal dimuat: '+e.message}
}
const observer=new MutationObserver(()=>{const detail=document.getElementById('report-detail');if(detail&&!detail.querySelector('[data-followup-panel]')){const save=detail.querySelector('#save-status');if(save){const id=detail.querySelector('#save-status')&&detail.querySelector('.detail-line b')?.textContent;if(id){window.__safeRoadSelectedReportId=id;mount()}}}});
document.addEventListener('DOMContentLoaded',()=>{const root=document.getElementById('report-detail');if(root)observer.observe(root,{childList:true,subtree:true})});
})();