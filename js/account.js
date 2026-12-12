(() => {
'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let mode='login';
const emailRedirectTo=()=>'https://imdadhabibi.github.io/Safe-Road/akun.html';
function setMode(next){mode=next;$('tab-login').classList.toggle('active',mode==='login');$('tab-register').classList.toggle('active',mode==='register');$('auth-submit').textContent=mode==='login'?'Login':'Buat akun';$('password').autocomplete=mode==='login'?'current-password':'new-password';$('auth-message').textContent='';$('resend-panel').classList.add('hidden')}
async function showSession(){
 const {data,error}=await window.safeRoadSupabase.auth.getSession();if(error)throw error;
 const user=data.session?.user;
 $('auth-panel').classList.toggle('hidden',!!user);$('signed-panel').classList.toggle('hidden',!user);
 if(!user)return;
 $('signed-email').textContent=user.email||'Akun SafeRoad';
 const rows=await SafeRoadStore.getMyReports();
 $('account-reports').innerHTML=rows.length?rows.map((r,i)=>'<article class="account-report account-report-clickable" tabindex="0" role="button" aria-expanded="false" data-report-index="'+i+'"><div><b>'+esc(r.road_name)+'</b><small>'+esc(r.id)+' · '+new Date(r.created_at).toLocaleString('id-ID')+'</small><small>'+esc(r.status)+'</small><small class="report-open-hint">Klik untuk melihat detail dan riwayat laporan</small></div><div class="account-report-actions"><span class="status-pill '+(r.status==='Terverifikasi'?'status-verified':r.status==='Ditolak'?'status-rejected':r.status==='Sudah Ditangani'?'status-done':'status-pending')+'">'+esc(r.status)+'</span>'+(r.status==='Menunggu Verifikasi'?'<button class="button button-outline button-small delete-own-report" type="button" data-id="'+esc(r.id)+'">Hapus laporan</button>':'')+'</div></article><div class="report-detail-panel" data-detail-index="'+i+'" hidden></div>').join(''):'<p>Belum ada laporan yang terhubung ke akun ini. Laporan berikutnya yang dikirim saat login akan otomatis masuk ke riwayat.</p>';
 $('account-reports').querySelectorAll('.account-report-clickable').forEach(el=>{const toggle=async()=>{const i=el.dataset.reportIndex,d=$('account-reports').querySelector('[data-detail-index="'+i+'"]'),r=rows[Number(i)];if(!d)return;const opening=d.hidden;d.hidden=!opening;el.setAttribute('aria-expanded',String(opening));if(opening){const h=Array.isArray(r.history)?r.history:[];d.innerHTML='<p><b>Status:</b> '+esc(r.status)+'</p><p><b>Tanggal:</b> '+esc(new Date(r.created_at).toLocaleString('id-ID'))+'</p><p><b>Deskripsi:</b> '+esc(r.description||'Tidak ada deskripsi')+'</p><p><b>Catatan admin:</b> '+esc(r.admin_note||'Belum ada catatan admin')+'</p><p><b>Koordinat:</b> '+(Number.isFinite(Number(r.latitude))&&Number.isFinite(Number(r.longitude))?esc(Number(r.latitude).toFixed(7))+', '+esc(Number(r.longitude).toFixed(7)):'Tidak tersedia')+'</p><h4>Riwayat perubahan status</h4>'+(h.length?'<ol>'+h.map(x=>'<li>'+esc(x.status||x.action||'Pembaruan')+' · '+esc(x.created_at||x.timestamp||x.at||'')+'</li>').join('')+'</ol>':'<p>Belum ada catatan perubahan status.</p>');try{const fs=await SafeRoadStore.getReportFollowups(r.id);const cards=await Promise.all(fs.map(async f=>{const urls=await Promise.all((f.photo_paths||[]).map(p=>SafeRoadStore.getFollowupPhotoUrl(p)));return '<article style="padding:12px 0;border-top:1px solid #dce6ef"><b>'+esc(f.status)+'</b><small style="display:block;color:#71869a">'+new Date(f.inspection_at||f.created_at).toLocaleString('id-ID')+'</small><p>'+esc(f.note)+'</p>'+(urls.length?'<div class="followup-photos">'+urls.map(u=>'<img src="'+u+'" alt="Foto tindak lanjut petugas">').join('')+'</div>':'')+'</article>'}));d.insertAdjacentHTML('beforeend','<section><h4>Tanggapan dan tindak lanjut petugas</h4>'+(cards.join('')||'<p>Belum ada tanggapan petugas.</p>')+'</section>')}catch(err){d.insertAdjacentHTML('beforeend','<p class="muted-text">Tanggapan petugas belum dapat dimuat: '+esc(err.message)+'</p>')}}};el.addEventListener('click',e=>{if(!e.target.closest('.delete-own-report'))toggle()});el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}})});
 $('account-reports').querySelectorAll('.delete-own-report').forEach(button=>button.addEventListener('click',async()=>{
  const id=button.dataset.id;
  if(!confirm('Hapus laporan ini? Penghapusan tidak dapat dibatalkan.'))return;
  button.disabled=true;button.textContent='Menghapus…';
  try{await SafeRoadStore.deleteMyReport(id);await showSession();}
  catch(err){alert('Laporan gagal dihapus: '+err.message);button.disabled=false;button.textContent='Hapus laporan';}
 }));
}
async function resendConfirmation(){
 const email=$('email').value.trim();
 if(!email){$('auth-message').textContent='Masukkan alamat email terlebih dahulu.';$('email').focus();return}
 $('resend-button').disabled=true;$('auth-message').textContent='Mengirim ulang email konfirmasi…';
 try{
  const {error}=await window.safeRoadSupabase.auth.resend({type:'signup',email,options:{emailRedirectTo:emailRedirectTo()}});
  if(error)throw error;
  $('auth-message').textContent='Permintaan kirim ulang berhasil diproses. Periksa Kotak Masuk dan Spam beberapa menit lagi.';
 }catch(err){$('auth-message').textContent=err.message||'Email konfirmasi belum dapat dikirim ulang.'}
 finally{$('resend-button').disabled=false}
}
document.addEventListener('DOMContentLoaded',async()=>{
 if(!window.safeRoadSupabaseConfigured){$('auth-message').textContent='Supabase belum terkonfigurasi.';return}
 $('tab-login').addEventListener('click',()=>setMode('login'));$('tab-register').addEventListener('click',()=>setMode('register'));
 $('resend-button').addEventListener('click',resendConfirmation);
 $('auth-form').addEventListener('submit',async e=>{
  e.preventDefault();$('auth-submit').disabled=true;$('auth-message').textContent='Memproses…';
  try{
   const email=$('email').value.trim(),password=$('password').value;
   if(mode==='register'){
    const {data,error}=await window.safeRoadSupabase.auth.signUp({email,password,options:{emailRedirectTo:emailRedirectTo()}});
    if(error)throw error;
    if(data.session){$('auth-message').textContent='Akun berhasil dibuat dan Anda sudah login.';await showSession()}
    else{$('auth-message').textContent='Pendaftaran diproses. Jika alamat email terdaftar dan belum dikonfirmasi, gunakan tombol kirim ulang di bawah.';$('resend-panel').classList.remove('hidden')}
   }else{
    const {error}=await window.safeRoadSupabase.auth.signInWithPassword({email,password});if(error)throw error;
    await showSession();
   }
  }catch(err){
   $('auth-message').textContent=err.message||'Proses akun gagal.';
   if(/email not confirmed|email_not_confirmed/i.test(err.message||''))$('resend-panel').classList.remove('hidden');
  }
  finally{$('auth-submit').disabled=false}
 });
 $('logout').addEventListener('click',async()=>{await window.safeRoadSupabase.auth.signOut();await showSession()});
 window.safeRoadSupabase.auth.onAuthStateChange(()=>{setTimeout(()=>showSession().catch(e=>$('account-reports').textContent=e.message),0)});
 await showSession();
});
})();