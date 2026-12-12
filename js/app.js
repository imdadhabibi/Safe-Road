(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n || 0).toLocaleString('id-ID');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const state = { map:null, accidents:null, blackspots:[], blacklinks:[], accidentLayer:null, blackspotPointLayer:null, blacklinkLayer:null, potholeLayer:null, userMarker:null, accuracy:null, selected:'blackspot', page:1, size:12, picking:false, watchId:null, profile:null };
  const files = {
    accidents:'data/accidents-coordinates.json',
    blackspot:'data/blackspot-segments.json.gz.b64',
    blacklink:'data/blacklink-roads.json.gz.b64',
    blacklinkGeometry:'data/blacklink-geometry-10-roads.geojson.gz.b64',
    blackspotPoints:'data/blackspot-cilacap-points.json.gz.b64'
  };
  async function getJSON(path) {
    const r=await fetch(path,{cache:'no-cache'});
    if(!r.ok) throw new Error('Tidak dapat memuat '+path+' ('+r.status+')');
    if(path.endsWith('accidents-coordinates.json')) {
      const manifest=await r.json();
      const parts=await Promise.all(manifest.parts.map(async part=>{
        const response=await fetch(part,{cache:'no-cache'});
        if(!response.ok) throw new Error('Bagian data kecelakaan tidak ditemukan: '+part);
        return (await response.text()).trim();
      }));
      if(!window.DecompressionStream) throw new Error('Browser perlu mendukung DecompressionStream. Gunakan Chrome, Edge, Firefox, atau Safari terbaru.');
      const binary=atob(parts.join('')), bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const coords=JSON.parse(await new Response(stream).text());
      return {type:'FeatureCollection',features:coords.map((xy,i)=>({
        type:'Feature',geometry:{type:'Point',coordinates:xy},
        properties:{event_label:'Kejadian kecelakaan historis 2025',record_number:i+1}
      }))};
    }
    if(path.endsWith('.gz.b64')) {
      if(!window.DecompressionStream) throw new Error('Browser perlu mendukung DecompressionStream. Gunakan Chrome, Edge, Firefox, atau Safari terbaru.');
      const b64=(await r.text()).trim(), bin=atob(b64), bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return JSON.parse(await new Response(stream).text());
    }
    return r.json();
  }
  function initMap() {
    if(!window.L) { $('map-status').textContent='Leaflet gagal dimuat. Periksa koneksi internet.'; return; }
    state.map=L.map('map',{scrollWheelZoom:true}).setView([-7.72,109.02],10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(state.map);
    state.accidentLayer=L.featureGroup().addTo(state.map); state.blackspotPointLayer=L.layerGroup().addTo(state.map); state.blacklinkLayer=L.layerGroup().addTo(state.map); state.potholeLayer=L.layerGroup().addTo(state.map);
    state.map.on('click',e=>{
      if(!state.picking)return;
      $('latitude').value=e.latlng.lat.toFixed(7); $('longitude').value=e.latlng.lng.toFixed(7);
      $('coordinate-status').textContent='Pin manual dipilih. Periksa kembali lokasi.';
      state.picking=false; $('pick-map-location').textContent='Pilih titik pada peta';
      $('map').classList.remove('map-picking'); $('laporan').scrollIntoView({behavior:'smooth'});
    });
    setTimeout(()=>state.map.invalidateSize(),250);
  }
  function renderAccidents() {
    if(!state.map || !state.accidents)return;
    state.accidentLayer.clearLayers();
    const layer=L.geoJSON(state.accidents,{
      pointToLayer:(_f,ll)=>L.circleMarker(ll,{radius:4,color:'#bd3044',weight:1,fillColor:'#e23d4d',fillOpacity:.72}),
      onEachFeature:(f,l)=>{
        const p=f.properties||{};
        l.bindPopup('<b>'+esc(p.road_name||'Lokasi kecelakaan')+'</b><br>'+esc(p.event_date||'-')+' '+esc(p.event_time||'')+
          '<br>Kategori: '+esc(p.accident_category||'-')+'<br>Tingkat: '+esc(p.severity_label||'-')+
          '<br>Meninggal: '+fmt(p.fatalities)+' · Luka ringan: '+fmt(p.minor_injuries));
      }
    });
    layer.eachLayer(l=>state.accidentLayer.addLayer(l));
    if($('toggle-accidents').checked)state.accidentLayer.addTo(state.map);
    const fs=state.accidents.features||[];
    $('accident-layer-count').textContent=fmt(fs.length)+' titik GPS dari sheet Fix';
    $('stat-accidents').textContent=fmt(fs.length);
    // Total fatalities is from the source workbook Fix (1,081 events; 195 fatalities). Coordinate archive is intentionally public-coordinate-only.
    $('stat-fatalities').textContent='195';
    $('map-status').textContent=fmt(fs.length)+' titik kecelakaan historis berhasil dimuat. Blackspot/Blacklink tersedia pada tabel analisis; geometri peta menunggu validasi GIS.';
    if(fs.length)state.map.fitBounds(state.accidentLayer.getBounds().pad(.06));
  }
  function renderBlackspotPoints(data) {
    if(!state.map || !data)return;
    state.blackspotPointLayer.clearLayers();
    (data.points||[]).forEach(row=>{
      const [lon,lat,roadIndex,distanceM,id]=row, road=(data.roads||[])[roadIndex]||'Nama ruas tidak tersedia';
      L.circleMarker([lat,lon],{radius:5,color:'#a34a08',weight:1.5,fillColor:'#f28c28',fillOpacity:.9})
       .bindPopup('<b>Lokasi Blackspot</b><br>'+esc(road)+'<br>ID titik: '+esc(id)+'<br>Jarak dari titik awal: '+fmt(distanceM)+' m'+
         '<br><b>Latitude:</b> <code>'+lat.toFixed(7)+'</code>'+
         '<br><b>Longitude:</b> <code>'+lon.toFixed(7)+'</code>'+
         '<br><small>CRS: WGS84 (EPSG:4326) · Sumber: Blackspot Cilacap.kml</small>')
       .bindTooltip(esc(road),{sticky:true}).addTo(state.blackspotPointLayer);
    });
    if($('toggle-blackspot-points').checked)state.blackspotPointLayer.addTo(state.map);
    $('blackspot-point-count').textContent=fmt((data.points||[]).length)+' titik pada '+fmt((data.roads||[]).length)+' ruas';
    $('map-status').textContent='Layer Blackspot KML berhasil dimuat: '+fmt((data.points||[]).length)+' titik pada '+fmt((data.roads||[]).length)+' ruas. Data historis kecelakaan dan geometri Blacklink tetap tersedia sebagai layer terpisah.';
  }
  function renderBlacklinkGeometry(data) {
    if(!state.map || !data)return;
    state.blacklinkLayer.clearLayers();
    const lineLayer=L.geoJSON(data,{
      style:()=>({color:'#7456c7',weight:5,opacity:.9,lineCap:'round',lineJoin:'round'}),
      onEachFeature:(feature,layer)=>{
        const p=feature.properties||{};
        layer.bindPopup('<b>Jalan Blacklink</b><br>'+esc(p.road_name||'Nama ruas tidak tersedia')+
          '<br>Segmen geometri: '+esc(p.segment_feature??'-')+
          '<br>Sumber CRS: '+esc(p.source_crs||'EPSG:32749')+
          '<br><small>Geometri berasal dari GeoPackage 10 Jalan Terbaik.</small>');
        layer.bindTooltip(esc(p.road_name||'Jalan Blacklink'),{sticky:true});
      }
    });
    lineLayer.eachLayer(layer=>state.blacklinkLayer.addLayer(layer));
    if($('toggle-blacklink').checked)state.blacklinkLayer.addTo(state.map);
    const bounds=lineLayer.getBounds();
    if(bounds.isValid())state.map.fitBounds(bounds.pad(0.07),{maxZoom:12});
    state.accidentLayer.eachLayer(layer=>{if(layer.bringToFront)layer.bringToFront();});
    $('blacklink-layer-count').textContent=fmt((data.features||[]).length)+' segmen pada 10 ruas dari GeoPackage';
    $('map-status').textContent='Data peta: '+fmt((state.accidents?.features||[]).length)+' titik kecelakaan, '+fmt((data.features||[]).length)+' segmen geometri Blacklink dari 10 ruas. 13 ruas Blacklink lainnya masih tersedia pada tabel, tetapi geometri belum tersedia dari file ini.';
  }
  const pill=s=>'<span class="status-pill '+(s==='Terverifikasi'?'status-verified':s==='Ditolak'?'status-rejected':s==='Sudah Ditangani'?'status-done':'status-pending')+'">'+esc(s)+'</span>';
  async function renderVerifiedReports(){
    if(!state.map)return;
    state.potholeLayer.clearLayers();
    const rows=await SafeRoadStore.getAllReports();
    rows.filter(r=>r.status==='Terverifikasi' && Number.isFinite(r.latitude) && Number.isFinite(r.longitude)).forEach(r=>{
      L.circleMarker([r.latitude,r.longitude],{radius:8,color:'#b77912',weight:2,fillColor:'#e8ad20',fillOpacity:.9})
       .bindPopup('<b>Jalan berlubang terverifikasi</b><br>'+esc(r.roadName)+'<br>'+esc(r.description)).addTo(state.potholeLayer);
    });
    if($('toggle-potholes').checked)state.potholeLayer.addTo(state.map);
  }
  async function renderMyReports(){
    const box=$('my-reports');
    try {
      const user=await SafeRoadStore.currentUser();
      if(user){
        const rows=await SafeRoadStore.getMyReports();
        box.innerHTML=rows.length?rows.map((r,i)=>'<article class="report-item report-item-clickable" tabindex="0" role="button" aria-expanded="false" data-report-index="'+i+'"><div><b>'+esc(r.road_name)+'</b><small>'+esc(r.id)+' · '+new Date(r.created_at).toLocaleString('id-ID')+'</small><small class="report-open-hint">Klik untuk melihat detail dan riwayat laporan</small></div><div class="report-history-actions">'+pill(r.status)+(r.status==='Menunggu Verifikasi'?'<button type="button" class="button button-outline button-small delete-own-report" data-id="'+esc(r.id)+'">Hapus</button>':'')+'</div></article><div class="report-detail-panel" data-detail-index="'+i+'" hidden></div>').join(''):'<p class="muted-text">Belum ada laporan dari akun ini.</p>';
        const toggleDetail=async el=>{const i=el.dataset.reportIndex,detail=box.querySelector('[data-detail-index="'+i+'"]'),r=rows[Number(i)];if(!detail||!r)return;const opening=detail.hidden;detail.hidden=!opening;el.setAttribute('aria-expanded',String(opening));if(opening){let history=Array.isArray(r.history)?r.history:[];detail.innerHTML='<div class="report-detail-grid"><p><b>Status:</b> '+esc(r.status)+'</p><p><b>Tanggal laporan:</b> '+esc(new Date(r.created_at).toLocaleString('id-ID'))+'</p><p><b>Deskripsi:</b> '+esc(r.description||'Tidak ada deskripsi')+'</p><p><b>Catatan admin:</b> '+esc(r.admin_note||'Belum ada catatan admin')+'</p><p><b>Koordinat:</b> '+(Number.isFinite(Number(r.latitude))&&Number.isFinite(Number(r.longitude))?esc(Number(r.latitude).toFixed(7))+', '+esc(Number(r.longitude).toFixed(7)):'Tidak tersedia')+'</p></div><h4>Riwayat perubahan status</h4>'+(history.length?'<ol>'+history.map(h=>'<li><b>'+esc(h.status||h.action||'Pembaruan')+'</b> · '+esc(h.created_at||h.timestamp||h.at||'')+(h.note?' — '+esc(h.note):'')+'</li>').join('')+'</ol>':'<p class="muted-text">Belum ada catatan perubahan status.</p>');try{const followups=await SafeRoadStore.getReportFollowups(r.id);const items=await Promise.all(followups.map(async f=>{const urls=await Promise.all((f.photo_paths||[]).map(p=>SafeRoadStore.getFollowupPhotoUrl(p)));return '<li><b>'+esc(f.status)+'</b> · '+new Date(f.inspection_at||f.created_at).toLocaleString('id-ID')+'<p>'+esc(f.note)+'</p>'+(urls.length?'<div class="followup-photos">'+urls.map(u=>'<img src="'+u+'" alt="Foto tindak lanjut petugas">').join('')+'</div>':'')+'</li>'}));detail.insertAdjacentHTML('beforeend','<h4>Tindak lanjut dan tanggapan petugas</h4>'+(items.length?'<ol>'+items.join('')+'</ol>':'<p class="muted-text">Belum ada tanggapan petugas.</p>'))}catch(err){detail.insertAdjacentHTML('beforeend','<p class="muted-text">Tanggapan petugas belum dapat dimuat: '+esc(err.message)+'</p>')}}};
        box.querySelectorAll('.report-item-clickable').forEach(el=>{el.addEventListener('click',e=>{if(e.target.closest('.delete-own-report'))return;toggleDetail(el)});el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleDetail(el)}})});
        box.querySelectorAll('.delete-own-report').forEach(button=>button.addEventListener('click',async()=>{
          if(!confirm('Hapus laporan ini? Laporan hanya dapat dihapus sebelum diverifikasi admin.'))return;
          button.disabled=true;button.textContent='Menghapus…';
          try{await SafeRoadStore.deleteMyReport(button.dataset.id);await renderMyReports();await renderVerifiedReports();}
          catch(err){alert('Laporan gagal dihapus: '+err.message);button.disabled=false;button.textContent='Hapus';}
        }));
        return;
      }
      const tokens=JSON.parse(localStorage.getItem('saferoad-guest-tracking')||'[]');
      if(!tokens.length){box.innerHTML='<p class="muted-text">Belum ada laporan tamu yang tersimpan di perangkat ini. Simpan kode pelacakan setelah mengirim laporan agar dapat memeriksa status dari perangkat mana pun.</p>';return;}
      const rows=await Promise.all(tokens.map(async token=>{try{return {token,report:await SafeRoadStore.getTrackingReport(token)}}catch(_){return null}}));
      const valid=rows.filter(Boolean);
      box.innerHTML=valid.map((item,i)=>'<article class="report-item report-item-clickable" tabindex="0" role="button" aria-expanded="false" data-guest-report="'+i+'"><div><b>'+esc(item.report.road_name)+'</b><small>'+esc(item.report.report_id)+' · '+new Date(item.report.created_at).toLocaleString('id-ID')+'</small><small class="report-open-hint">Klik untuk melihat status dan tanggapan petugas</small></div>'+pill(item.report.status)+'</article><div class="report-detail-panel" data-guest-detail="'+i+'" hidden></div>').join('')||'<p class="muted-text">Belum ada riwayat pelacakan yang ditemukan.</p>';
      valid.forEach((item,i)=>{
        const card=box.querySelector('[data-guest-report="'+i+'"]'),detail=box.querySelector('[data-guest-detail="'+i+'"]');
        const open=async()=>{const opening=detail.hidden;detail.hidden=!opening;card.setAttribute('aria-expanded',String(opening));if(!opening||detail.dataset.loaded)return;
          detail.innerHTML='<p class="muted-text">Memuat tanggapan petugas...</p>';
          try{const followups=await SafeRoadStore.getTrackingFollowups(item.token);detail.innerHTML='<div class="report-detail-grid"><p><b>Status saat ini:</b> '+esc(item.report.status)+'</p><p><b>Tanggal laporan:</b> '+new Date(item.report.created_at).toLocaleString('id-ID')+'</p></div><h4>Tindak lanjut dan tanggapan petugas</h4>'+(followups.length?'<ol>'+followups.map(f=>'<li><b>'+esc(f.status)+'</b> · '+new Date(f.inspection_at||f.created_at).toLocaleString('id-ID')+'<p>'+esc(f.note)+'</p></li>').join('')+'</ol>':'<p class="muted-text">Belum ada tanggapan petugas.</p>');detail.dataset.loaded='1'}
          catch(err){detail.textContent='Tanggapan petugas belum dapat dimuat: '+err.message}
        };
        card.addEventListener('click',open);card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}})
      });
    } catch(e) { box.innerHTML='<p class="muted-text">Riwayat belum dapat dimuat: '+esc(e.message)+'</p>'; }
  }
  function renderTable(){
    const bs=state.selected==='blackspot', data=bs?state.blackspots:state.blacklinks;
    const query=$('analysis-search').value.trim().toLowerCase();
    const found=data.filter(r=>Object.values(r).some(v=>String(v??'').toLowerCase().includes(query)));
    const pages=Math.max(1,Math.ceil(found.length/state.size));state.page=Math.min(state.page,pages);
    const rows=found.slice((state.page-1)*state.size,state.page*state.size);
    const cols=bs?[['road_name','Ruas jalan'],['sta_text','STA / rentang'],['accident_count_xi','Kecelakaan (Xi)'],['total_xi','Total Xi'],['si','SI'],['status','Status']]
      :[['road_name','Ruas jalan'],['total_accidents','Kecelakaan'],['fatalities','Meninggal'],['serious_injuries','Luka berat'],['minor_injuries','Luka ringan'],['ean_total','EAN total'],['ucl','UCL'],['bka','BKA'],['rank','Peringkat'],['classification','Klasifikasi']];
    $('analysis-head').innerHTML='<tr>'+cols.map(c=>'<th>'+c[1]+'</th>').join('')+'</tr>';
    $('analysis-body').innerHTML=rows.length?rows.map(r=>'<tr>'+cols.map(([k])=>'<td>'+esc(typeof r[k]==='number'?r[k].toLocaleString('id-ID',{maximumFractionDigits:2}):r[k]??'-')+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+cols.length+'">Data tidak ditemukan.</td></tr>';
    $('analysis-count').textContent=fmt(found.length)+' data · sumber '+(bs?'CUSSUM':'EAN & UCL');
    $('page-indicator').textContent='Halaman '+state.page+' dari '+pages;
    $('prev-page').disabled=state.page<=1;$('next-page').disabled=state.page>=pages;
    $('download-current').disabled=!data.length;
  }
  function downloadCSV(){
    const bs=state.selected==='blackspot', rows=bs?state.blackspots:state.blacklinks;
    if(!rows.length)return;
    const fields=Object.keys(rows[0]), csv=[fields.join(','),...rows.map(r=>fields.map(k=>'"'+String(r[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=(bs?'jalan-blackspot':'jalan-blacklink')+'.csv';a.click();URL.revokeObjectURL(url);
  }
  function readProfile(){try{return JSON.parse(localStorage.getItem('saferoad-demo-profile')||'null')}catch(_){return null}}
  function ensureProfile(){
    const name=$('reporter-name').value.trim()||'Pengguna SafeRoad',contact=$('reporter-contact').value.trim();
    let p=state.profile||readProfile();
    if(!p||p.name!==name||p.contact!==contact){p={id:'demo-'+(crypto.randomUUID?crypto.randomUUID():Date.now()),name,contact};localStorage.setItem('saferoad-demo-profile',JSON.stringify(p))}
    state.profile=p;$('profile-box').hidden=false;
    $('profile-box').innerHTML='<b>Profil demo:</b> '+esc(name)+(contact?' · '+esc(contact):'')+'<br><small>Hanya tersimpan di browser ini; belum merupakan akun online.</small>';
    return p;
  }
  function setCoordinates(lat,lon,msg){$('latitude').value=lat.toFixed(7);$('longitude').value=lon.toFixed(7);$('coordinate-status').textContent=msg||'Koordinat berhasil diisi.'}
  function gps(target){
    if(!navigator.geolocation){$('map-status').textContent='Browser tidak mendukung GPS.';return}
    const button=$(target),old=button.textContent;button.disabled=true;button.textContent='Mencari lokasi…';
    const success=pos=>{
      const {latitude:lat,longitude:lon,accuracy}=pos.coords;
      if(target==='get-location'){
        if(state.userMarker)state.map.removeLayer(state.userMarker);if(state.accuracy)state.map.removeLayer(state.accuracy);
        state.userMarker=L.marker([lat,lon]).addTo(state.map).bindPopup('Posisi Anda · akurasi ±'+Math.round(accuracy)+' m').openPopup();
        state.accuracy=L.circle([lat,lon],{radius:accuracy,color:'#1769df',fillOpacity:.08,weight:1}).addTo(state.map);
        state.map.setView([lat,lon],15);$('map-status').textContent='Lokasi GPS aktif. Akurasi ±'+Math.round(accuracy)+' meter.';
        button.textContent='◎ Aktifkan GPS';
        nearby(lat,lon);
      }else{setCoordinates(lat,lon,'GPS diperoleh · akurasi ±'+Math.round(accuracy)+' m. Periksa titik sebelum mengirim.');button.textContent=old}
      button.disabled=false;
    };
    const fail=e=>{const m=e.code===1?'Izin lokasi ditolak. Aktifkan izin lokasi browser.':'Lokasi tidak dapat diperoleh. Periksa GPS dan koneksi.';if(target==='get-location')$('map-status').textContent=m;else $('coordinate-status').textContent=m;button.disabled=false;button.textContent=old};
    navigator.geolocation.getCurrentPosition(success,fail,{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
  }
  function distance(a,b,c,d){const rad=x=>x*Math.PI/180,R=6371000,p=rad(c-a),q=rad(d-b),x=Math.sin(p/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(q/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
  async function nearby(lat,lon){
    const reports=await SafeRoadStore.getAllReports();
    const near=reports.filter(r=>r.status==='Terverifikasi'&&distance(lat,lon,r.latitude,r.longitude)<=500);
    $('safety-note').textContent=near.length?'Perhatian: ada '+near.length+' laporan jalan berlubang terverifikasi dalam radius 500 meter. Kurangi kecepatan dan tetap waspada.':'Tidak ada laporan jalan berlubang terverifikasi dalam radius 500 meter dari lokasi GPS Anda. Layer historis tidak otomatis menjadi peringatan.';
    if(near.length)$('safety-note').parentElement.parentElement.classList.add('notice-active');
    else $('safety-note').parentElement.parentElement.classList.remove('notice-active');
  }
  async function reportSubmit(e){
    e.preventDefault();$('report-message').textContent='';
    if(!$('report-form').reportValidity())return;
    const lat=Number($('latitude').value),lon=Number($('longitude').value),file=$('report-photo').files[0];
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -90||lat>90||lon < -180||lon>180){$('report-message').textContent='Koordinat tidak valid.';return}
    if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){$('report-message').textContent='Unggah foto JPG/PNG/WEBP maksimal 5 MB.';return}
    if(!$('report-consent').checked){$('report-message').textContent='Persetujuan wajib dicentang.';return}
    try{
      const blob=file.slice(0,file.size,file.type);
      const result=await SafeRoadStore.addReport({reporterName:$('reporter-name').value.trim(),reporterContact:$('reporter-contact').value.trim(),roadName:$('road-name').value.trim(),description:$('report-description').value.trim(),latitude:lat,longitude:lon,photoBlob:blob});
      if(!result.registered){
        const tokens=JSON.parse(localStorage.getItem('saferoad-guest-tracking')||'[]');tokens.unshift(result.trackingToken);localStorage.setItem('saferoad-guest-tracking',JSON.stringify([...new Set(tokens)].slice(0,20)));
        $('tracking-code').value=result.trackingToken;
        $('report-message').textContent='Laporan berhasil dikirim. Kode pelacakan Anda: '+result.trackingToken+' — salin dan simpan kode ini untuk melacak laporan dari perangkat lain.';
      } else $('report-message').textContent='Laporan berhasil dikirim dan terhubung ke akun Anda. Status: Menunggu Verifikasi.';
      $('report-message').className='form-message success';$('report-form').reset();
      $('photo-preview').classList.add('hidden');$('photo-preview').removeAttribute('src');$('coordinate-status').textContent='Koordinat belum diisi.';
      await renderMyReports();await renderVerifiedReports();
    }catch(err){const duplicate=String(err.message||'').toLowerCase().includes('duplikat');$('report-message').textContent=(duplicate?'Laporan terindikasi duplikat: ':'Gagal menyimpan laporan: ')+err.message;$('report-message').className='form-message error'}
  }
  async function trackGuestReport(e){
    e.preventDefault();const token=$('tracking-code').value.trim();
    try{const r=await SafeRoadStore.getTrackingReport(token);$('tracking-message').textContent='Laporan '+r.report_id+' · '+r.road_name+' · Status: '+r.status+' · Dibuat '+new Date(r.created_at).toLocaleString('id-ID');$('tracking-message').className='form-message success'}
    catch(err){$('tracking-message').textContent=err.message;$('tracking-message').className='form-message error'}
  }
  function setup(){
    $('mobile-menu').addEventListener('click',()=>{const open=$('main-nav').classList.toggle('open');$('mobile-menu').setAttribute('aria-expanded',String(open))});
    $('main-nav').querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>$('main-nav').classList.remove('open')));
    $('toggle-accidents').addEventListener('change',e=>{if(!state.map)return;e.target.checked?state.accidentLayer.addTo(state.map):state.map.removeLayer(state.accidentLayer)});
    $('toggle-blackspot-points').addEventListener('change',e=>{if(!state.map)return;e.target.checked?state.blackspotPointLayer.addTo(state.map):state.map.removeLayer(state.blackspotPointLayer)});
    $('toggle-blacklink').addEventListener('change',e=>{if(!state.map)return;e.target.checked?state.blacklinkLayer.addTo(state.map):state.map.removeLayer(state.blacklinkLayer)});
    $('toggle-potholes').addEventListener('change',e=>{if(!state.map)return;e.target.checked?renderVerifiedReports():state.map.removeLayer(state.potholeLayer)});
    $('toggle-user').addEventListener('change',e=>{if(e.target.checked)return;if(state.userMarker)state.map.removeLayer(state.userMarker);if(state.accuracy)state.map.removeLayer(state.accuracy);state.userMarker=state.accuracy=null});
    $('get-location').addEventListener('click',()=>gps('get-location'));$('report-gps').addEventListener('click',()=>gps('report-gps'));
    $('pick-map-location').addEventListener('click',()=>{state.picking=!state.picking;$('pick-map-location').textContent=state.picking?'Klik lokasi pada peta…':'Pilih titik pada peta';$('coordinate-status').textContent=state.picking?'Klik titik yang diinginkan pada peta.':'Pemilihan titik dibatalkan.';$('map').classList.toggle('map-picking',state.picking);if(state.picking)$('peta').scrollIntoView({behavior:'smooth'})});
    $('report-form').addEventListener('submit',reportSubmit);$('tracking-form').addEventListener('submit',trackGuestReport);
    $('report-photo').addEventListener('change',()=>{const f=$('report-photo').files[0];if(!f)return;const old=$('photo-preview').dataset.url;if(old)URL.revokeObjectURL(old);const url=URL.createObjectURL(f);$('photo-preview').dataset.url=url;$('photo-preview').src=url;$('photo-preview').classList.remove('hidden')});
    document.querySelectorAll('.data-tab').forEach(b=>b.addEventListener('click',()=>{state.selected=b.dataset.kind;state.page=1;document.querySelectorAll('.data-tab').forEach(x=>x.classList.toggle('active',x===b));renderTable()}));
    $('analysis-search').addEventListener('input',()=>{state.page=1;renderTable()});
    $('prev-page').addEventListener('click',()=>{state.page=Math.max(1,state.page-1);renderTable()});$('next-page').addEventListener('click',()=>{state.page++;renderTable()});$('download-current').addEventListener('click',downloadCSV);
    window.addEventListener('resize',()=>state.map&&setTimeout(()=>state.map.invalidateSize(),120));
    window.addEventListener('focus',()=>{renderMyReports();renderVerifiedReports()});
    // Keep the homepage report history in sync when the reporter signs in or out.
    if(window.safeRoadSupabase?.auth?.onAuthStateChange){
      window.safeRoadSupabase.auth.onAuthStateChange((_event,session)=>{
        Promise.resolve().then(()=>renderMyReports()).catch(err=>{
          $('my-reports').innerHTML='<p class="muted-text">Riwayat belum dapat dimuat: '+esc(err.message)+'</p>';
        });
      });
    }
  }
  async function boot(){
    setup();
    initMap();
    try{
      const [acc,bs,bl]=await Promise.all([getJSON(files.accidents),getJSON(files.blackspot),getJSON(files.blacklink)]);
      state.accidents=acc;state.blackspots=bs;state.blacklinks=bl;
      renderAccidents();renderTable();
      try { const points=await getJSON(files.blackspotPoints); renderBlackspotPoints(points); }
      catch(pointError) { $('blackspot-point-count').textContent='Data titik gagal dimuat'; $('map-status').textContent='Data Blackspot KML gagal dimuat: '+pointError.message; }
      $('stat-blackspot').textContent=fmt(bs.length);$('stat-blacklink').textContent=fmt(bl.length);
      $('map-status').textContent='Data dimuat: '+fmt(acc.features.length)+' kejadian, '+fmt(bs.length)+' Blackspot dan '+fmt(bl.length)+' Blacklink. Sedang memuat geometri 10 ruas Blacklink dari GeoPackage.';
      try { const geometry=await getJSON(files.blacklinkGeometry); renderBlacklinkGeometry(geometry); }
      catch(geometryError) { $('blacklink-layer-count').textContent='Geometri belum dapat dimuat'; $('map-status').textContent='Data tabel dan titik kecelakaan tersedia. Geometri Blacklink gagal dimuat: '+geometryError.message; }
    }catch(err){$('map-status').textContent=err.message+' Jalankan melalui HTTPS/localhost dan pastikan folder data tersedia.';$('analysis-body').innerHTML='<tr><td>Data belum dapat dimuat: '+esc(err.message)+'</td></tr>'}
    await renderMyReports();await renderVerifiedReports();
  }
  document.addEventListener('DOMContentLoaded',boot);
})();