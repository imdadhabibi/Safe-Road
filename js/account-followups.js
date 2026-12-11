(() => {
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const loaded=new WeakSet();
async function hydrate(panel){
 if(panel.hidden||loaded.has(panel))return;
 const article=panel.previousElementSibling;if(!article||!article.classList.contains('account-report'))return;
 loaded.add(panel);
 try{
  const rows=await SafeRoadStore.getMyReports(),row=rows[Number(article.dataset.reportIndex)];
  if(!row)return;
  const followups=await SafeRoadStore.getReportFollowups(row.id);
  const entries=await Promise.all(followups.map(async f=>{
   const urls=await Promise.all((f.photo_paths||[]).map(p=>SafeRoadStore.getFollowupPhotoUrl(p)));
   return '<article style="padding:12px 0;border-top:1px solid #dce6ef"><b>'+esc(f.status)+'</b><small style="display:block;color:#71869a">'+new Date(f.inspection_at||f.created_at).toLocaleString('id-ID')+'</small><p>'+esc(f.note)+'</p>'+(urls.length?'<div class="followup-photos">'+urls.map(u=>'<img src="'+u+'" alt="Foto tindak lanjut petugas">').join('')+'</div>':'')+'</article>';
  }));
  panel.insertAdjacentHTML('beforeend','<section class="report-followup-view"><h4>Tanggapan dan tindak lanjut petugas</h4>'+(entries.join('')||'<p>Belum ada tanggapan petugas.</p>')+'</section>');
 }catch(e){panel.insertAdjacentHTML('beforeend','<p class="muted-text">Tanggapan petugas belum dapat dimuat: '+esc(e.message)+'</p>')}
}
document.addEventListener('DOMContentLoaded',()=>{
 const root=document.getElementById('account-reports');if(!root)return;
 const observer=new MutationObserver(()=>root.querySelectorAll('.report-detail-panel:not([hidden])').forEach(hydrate));
 observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
});
})();