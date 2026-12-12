/* NINH XÁ SỐ – Soạn tin truyền thông
 * Chỉ hoạt động trong hộp thoại Quản lý hiện có; không tạo trang/menu điều hướng mới.
 */
(function(){
  'use strict';
  window.nxCommunication = window.nxCommunication || {
    tab:'compose', section:'active', templateSection:'active',
    contents:[], templates:[], history:[], versions:[], versionHistory:[],
    selectedId:null, selectedContent:null, templateEditingId:null,
    versionPreview:null, versionCompare:null, restoreNotice:null
  };
  function C(){return window.nxCommunication;}
  function admin(){return typeof requireAdmin==='function' && requireAdmin() && window.sb !== null;}
  function escv(v){return typeof esc==='function'?esc(String(v==null?'':v)):String(v==null?'':v).replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];});}
  function notify(m){alert(m);}
  async function auditCommunication(action,id,beforeData,afterData){
    if(typeof window.nxLogAudit!=='function')return false;
    return window.nxLogAudit(action,String(id||''),{
      entity_type:'communication_record',entity_id:id||null,
      before_data:beforeData||null,after_data:afterData||null
    });
  }
  function communicationAuditWarning(ok){
    if(!ok)notify('Thao tác đã lưu nhưng nhật ký kiểm toán trung tâm chưa xác nhận đồng bộ. Vui lòng kiểm tra hàng đợi nhật ký.');
  }
  function dateText(v){if(!v)return 'Chưa xác định';var d=new Date(v);return isNaN(d.getTime())?String(v):d.toLocaleString('vi-VN');}
  function client(){return window.sb || sb;}
  function ensureCommunicationWorkspace(){
    var page=document.getElementById('adminCommunicationPage');
    if(page)return page;
    var anchor=document.getElementById('adminHomePage');
    if(!anchor||!anchor.parentNode)throw new Error('Không tìm thấy vùng trang Quản lý để mở Soạn tin truyền thông.');
    page=document.createElement('section');
    page.id='adminCommunicationPage';
    page.className='admin-workspace-page';
    page.style.display='none';
    page.innerHTML='<div class="admin-page-heading">'
      +'<button class="admin-back-btn" type="button" onclick="showAdminWorkspace(\'home\')">‹ Trang chủ</button>'
      +'<div><h2>Soạn tin truyền thông</h2><p>Biên tập, quản lý và sử dụng nội dung trên các kênh truyền thông.</p></div>'
      +'</div><div class="nx-comms-tabs" role="tablist" aria-label="Soạn tin truyền thông">'
      +'<button type="button" id="nxCommsTabCompose" class="nx-comms-tab active" role="tab" aria-selected="true" onclick="switchCommunicationTab(\'compose\')">Soạn nội dung</button>'
      +'<button type="button" id="nxCommsTabTemplates" class="nx-comms-tab" role="tab" aria-selected="false" onclick="switchCommunicationTab(\'templates\')">Thư viện mẫu</button>'
      +'<button type="button" id="nxCommsTabHistory" class="nx-comms-tab" role="tab" aria-selected="false" onclick="switchCommunicationTab(\'history\')">Lịch sử soạn tin</button>'
      +'<button type="button" id="nxCommsTabHelp" class="nx-comms-tab" role="tab" aria-selected="false" onclick="switchCommunicationTab(\'help\')">Hướng dẫn sử dụng</button>'
      +'</div><div id="nxCommsPanel"><p class="card-meta">Đang tải dữ liệu...</p></div>';
    anchor.parentNode.appendChild(page);
    return page;
  }
  var originalShowAdminWorkspace=window.showAdminWorkspace;
  if(typeof originalShowAdminWorkspace==='function'){
    window.showAdminWorkspace=function(target){
      var page=document.getElementById('adminCommunicationPage');
      if(page){page.classList.remove('active');page.style.display='none';}
      if(target==='comms'){
        if(!admin())return;
        var workspace=ensureCommunicationWorkspace();
        window.__nxPreserveWorkspaceScroll = true;
        try { originalShowAdminWorkspace('home'); }
        finally { window.__nxPreserveWorkspaceScroll = false; }
        document.querySelectorAll('#adminArea .admin-workspace-page').forEach(function(el){
          el.classList.remove('active');el.style.display='none';
        });
        workspace.classList.add('active');workspace.style.display='block';
        return;
      }
      return originalShowAdminWorkspace(target);
    };
  }
  window.openCommunicationComposer=async function(){
    if(!admin())return;
    var c=C();
    c.tab='compose';c.section='active';c.selectedId=null;c.selectedContent=null;
    c.versions=[];c.versionHistory=[];c.templateEditingId=null;
    c.versionPreview=null;c.versionCompare=null;c.restoreNotice=null;
    try{
      ensureCommunicationWorkspace();
      window.showAdminWorkspace('comms');
      await window.reloadCommunicationData();
    }catch(e){
      notify('Không mở được trang Soạn tin truyền thông: '+(e.message||e));
    }
  };
  window.reloadCommunicationData=async function(){
    if(!admin())return;
    var c=C(),el=document.getElementById('nxCommsPanel'),db=client();
    if(el)el.innerHTML='<p class="card-meta">Đang tải dữ liệu...</p>';
    try{
      var results=await Promise.all([
        db.from('communication_contents').select('*').order('updated_at',{ascending:false}),
        db.from('communication_templates').select('*').order('updated_at',{ascending:false})
      ]);
      if(results[0].error)throw results[0].error;
      if(results[1].error)throw results[1].error;
      c.contents=results[0].data||[];c.templates=results[1].data||[];
      if(c.selectedId){
        var vr=await db.from('communication_channel_versions').select('*').eq('content_id',c.selectedId).order('channel');
        if(vr.error)throw vr.error;
        c.versions=vr.data||[];
        await loadCommunicationVersionHistory(c.selectedId);
        c.selectedContent=c.contents.find(function(x){return x.id===c.selectedId;})||c.selectedContent;
      }
      window.renderCommunicationPanel();
    }catch(e){
      if(el)el.innerHTML='<div class="notice-box">Chưa tải được dữ liệu: '+escv(e.message||e)+'</div><button class="btn btn-outline" onclick="reloadCommunicationData()">Thử tải lại</button>';
    }
  };
  window.switchCommunicationTab=function(tab){
    if(!admin())return;
    C().tab=tab;
    ['compose','templates','history','help'].forEach(function(k){
      var id='nxCommsTab'+({compose:'Compose',templates:'Templates',history:'History',help:'Help'}[k]);
      var b=document.getElementById(id);
      if(b){b.classList.toggle('active',k===tab);b.setAttribute('aria-selected',String(k===tab));}
    });
    window.renderCommunicationPanel();
  };
  window.renderCommunicationPanel=function(){
    if(!admin())return;
    var c=C(),el=document.getElementById('nxCommsPanel');if(!el)return;
    if(c.tab==='compose')el.innerHTML=window.renderCommunicationContents();
    else if(c.tab==='templates')el.innerHTML=window.renderCommunicationTemplates();
    else if(c.tab==='history')window.renderCommunicationHistory();
    else el.innerHTML=window.renderCommunicationHelp();
  };
  window.renderCommunicationContents=function(){
    var c=C();if(c.selectedContent)return window.renderCommunicationEditor(c.selectedContent);
    var archived=c.section==='archive',rows=c.contents.filter(function(x){return archived?!!x.archived_at:!x.archived_at;});
    return '<div class="nx-comms-toolbar"><button class="btn btn-primary" onclick="newCommunicationContent()">＋ Soạn nội dung mới</button><button class="btn btn-outline" onclick="reloadCommunicationData()">Tải lại</button></div>'
      +'<div class="nx-comms-section-tabs"><button class="btn '+(!archived?'btn-primary':'btn-outline')+'" onclick="setCommunicationSection(\'active\')">Đang quản lý ('+c.contents.filter(function(x){return !x.archived_at;}).length+')</button><button class="btn '+(archived?'btn-primary':'btn-outline')+'" onclick="setCommunicationSection(\'archive\')">Kho lưu trữ ('+c.contents.filter(function(x){return !!x.archived_at;}).length+')</button></div>'
      +(rows.map(function(x){return '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><strong>'+escv(x.title)+'</strong><span class="badge '+(x.status==='completed'?'success':'warning')+'">'+(x.status==='completed'?'Hoàn thiện':'Bản nháp')+'</span></div><div class="card-meta">'+escv(x.category||'Chưa phân loại')+' · Cập nhật: '+dateText(x.updated_at)+'</div>'+(x.planned_date?'<div class="card-meta">Dự kiến: '+escv(x.planned_date)+(x.planned_time?' · '+escv(String(x.planned_time).slice(0,5)):'')+'</div>':'')+'<div class="nx-comms-card-actions">'+(archived?'<button class="btn btn-primary btn-sm" onclick="restoreCommunicationContent(\''+x.id+'\')">Khôi phục</button>':'<button class="btn btn-primary btn-sm" onclick="selectCommunicationContent(\''+x.id+'\')">Mở nội dung</button><button class="btn btn-outline btn-sm" onclick="archiveCommunicationContent(\''+x.id+'\')">Lưu trữ</button>')+'</div></div>';}).join('')||'<p class="card-meta">'+(archived?'Kho lưu trữ chưa có nội dung.':'Chưa có nội dung truyền thông. Bấm “Soạn nội dung mới” để bắt đầu.')+'</p>');
  };
  window.setCommunicationSection=function(s){C().section=s==='archive'?'archive':'active';window.renderCommunicationPanel();};
  window.newCommunicationContent=function(){
    if(!admin())return;var c=C();c.selectedId=null;c.versions=[];c.versionHistory=[];c.versionPreview=null;c.versionCompare=null;c.restoreNotice=null;
    c.selectedContent={title:'',category:'',priority:'Bình thường',planned_date:'',planned_time:'',location:'',original_content:'',reference_material:'',editorial_note:'',internal_note:'',status:'draft'};
    window.renderCommunicationPanel();
  };
  window.selectCommunicationContent=async function(id){
    if(!admin())return;var c=C(),item=c.contents.find(function(x){return x.id===id;});if(!item)return;
    c.selectedId=id;c.selectedContent=item;
    var r=await client().from('communication_channel_versions').select('*').eq('content_id',id).order('channel');
    if(r.error){notify('Không tải được phiên bản theo kênh: '+r.error.message);return;}
    c.versions=r.data||[];await loadCommunicationVersionHistory(id);window.renderCommunicationPanel();
  };
  async function loadCommunicationVersionHistory(contentId){
    var r=await client().from('communication_history')
      .select('id,entity_type,action,before_data,after_data,created_at')
      .eq('content_id',contentId).eq('entity_type','channel_version')
      .order('created_at',{ascending:true});
    if(r.error)throw r.error;
    C().versionHistory=r.data||[];
  }
  function channelVersionSnapshots(channel){
    var c=C(),byNumber={};
    (c.versionHistory||[]).forEach(function(h){
      var d=h.after_data||{},n=Number(d.version_no);
      if(d.channel!==channel||!Number.isInteger(n)||n<1||typeof d.body!=='string')return;
      if(!byNumber[n]){
        byNumber[n]={version_no:n,body:d.body,status:d.status||'draft',
          created_at:h.created_at,updated_at:h.created_at,
          history_id:h.id};
      }
    });
    var current=(c.versions||[]).find(function(v){return v.channel===channel;});
    if(current&&!byNumber[Number(current.version_no)]){
      byNumber[Number(current.version_no)]={version_no:Number(current.version_no),
        body:current.body,status:current.status,created_at:current.created_at,
        updated_at:current.updated_at,history_id:null};
    }
    return Object.keys(byNumber).map(function(k){return byNumber[k];})
      .sort(function(a,b){return a.version_no-b.version_no;});
  }
  function findCommunicationVersion(channel,versionNo){
    return channelVersionSnapshots(channel).find(function(v){return v.version_no===Number(versionNo);})||null;
  }
  window.viewCommunicationVersion=async function(channel,versionNo){
    var c=C(),snapshot=findCommunicationVersion(channel,versionNo);
    c.versionPreview={channel:channel,versionNo:Number(versionNo)};c.versionCompare=null;
    window.renderCommunicationPanel();
    var ok=await auditCommunication('XEM_PHIEN_BAN_TRUYEN_THONG',c.selectedId,{
      channel:channel,version_no:Number(versionNo)-1
    },{channel:channel,version_no:Number(versionNo)});
    communicationAuditWarning(ok);
  };
  window.compareCommunicationVersion=function(channel,versionNo){
    var c=C();c.versionCompare={channel:channel,versionNo:Number(versionNo)};c.versionPreview=null;
    window.renderCommunicationPanel();
  };
  window.closeCommunicationVersionDetail=function(){
    var c=C();c.versionPreview=null;c.versionCompare=null;window.renderCommunicationPanel();
  };
  window.restoreCommunicationVersion=async function(channel,versionNo){
    if(!admin())return;
    var snapshot=findCommunicationVersion(channel,versionNo);
    if(!snapshot){notify('Không tìm thấy nội dung phiên bản cần khôi phục.');return;}
    C().restoreNotice={channel:channel,versionNo:Number(versionNo)};
    C().versionPreview=null;C().versionCompare=null;
    window.renderCommunicationPanel();
    var ok=await auditCommunication('KHOI_PHUC_PHIEN_BAN_SOAN',C().selectedId,null,{channel:channel,source_version_no:Number(versionNo)});
    communicationAuditWarning(ok);
    notify('Đã đưa nội dung Phiên bản '+versionNo+' vào ô soạn. Đây chưa phải thao tác lưu; nhấn “Lưu phiên bản” để tạo phiên bản mới và giữ nguyên lịch sử cũ.');
  };
  window.renderCommunicationEditor=function(item){
    var c=C(),isNew=!c.selectedId,channels={loa:'Loa truyền thanh',zalo:'Zalo',facebook:'Facebook',sms:'SMS'},versions=c.versions||[];
    var html='<div class="nx-comms-toolbar"><button class="btn btn-outline btn-sm" onclick="backToCommunicationList()">‹ Danh sách nội dung</button></div>'
      +'<div class="form-group"><label for="nxCommsTitle">Tiêu đề nội dung *</label><input id="nxCommsTitle" class="form-control" maxlength="200" value="'+escv(item.title||'')+'" placeholder="Nhập tiêu đề"/></div>'
      +'<div class="nx-comms-field-grid"><div class="form-group"><label for="nxCommsCategory">Loại nội dung</label><input id="nxCommsCategory" class="form-control" maxlength="100" value="'+escv(item.category||'')+'" placeholder="Nhập loại nội dung"/></div><div class="form-group"><label for="nxCommsPriority">Mức độ ưu tiên</label><select id="nxCommsPriority" class="form-control">'+['Thấp','Bình thường','Cao','Khẩn'].map(function(v){return '<option '+((item.priority||'Bình thường')===v?'selected':'')+'>'+v+'</option>';}).join('')+'</select></div><div class="form-group"><label for="nxCommsDate">Ngày dự kiến</label><input id="nxCommsDate" type="date" class="form-control" value="'+escv(item.planned_date||'')+'"/></div><div class="form-group"><label for="nxCommsTime">Thời gian</label><input id="nxCommsTime" type="time" class="form-control" value="'+escv(String(item.planned_time||'').slice(0,5))+'"/></div></div>'
      +'<div class="form-group"><label for="nxCommsLocation">Địa điểm</label><input id="nxCommsLocation" class="form-control" maxlength="250" value="'+escv(item.location||'')+'" placeholder="Nhập địa điểm nếu có"/></div>'
      +'<div class="form-group"><label for="nxCommsOriginal">Nội dung gốc</label><textarea id="nxCommsOriginal" class="form-control" maxlength="10000" rows="7" placeholder="Nhập nội dung đầy đủ...">'+escv(item.original_content||'')+'</textarea><div class="card-meta">'+(item.original_content||'').length+'/10000 ký tự</div></div>'
      +'<div class="form-group"><label for="nxCommsReference">Tài liệu tham khảo</label><textarea id="nxCommsReference" class="form-control" maxlength="4000" rows="2">'+escv(item.reference_material||'')+'</textarea></div>'
      +'<div class="form-group"><label for="nxCommsEditorial">Ghi chú biên tập</label><textarea id="nxCommsEditorial" class="form-control" maxlength="4000" rows="2">'+escv(item.editorial_note||'')+'</textarea></div>'
      +'<div class="form-group"><label for="nxCommsInternal">Ghi chú nội bộ</label><textarea id="nxCommsInternal" class="form-control" maxlength="4000" rows="2">'+escv(item.internal_note||'')+'</textarea></div>'
      +'<div class="nx-comms-toolbar"><button class="btn btn-primary" onclick="saveCommunicationContent(\'draft\')">Lưu bản nháp</button><button class="btn btn-outline" onclick="saveCommunicationContent(\'completed\')">Lưu hoàn thiện</button></div>';
    if(!isNew){
      html+='<div class="section-header"><h3>Phiên bản theo kênh</h3></div><p class="nx-comms-muted">Mỗi kênh có lịch sử phiên bản riêng. Các phiên bản cũ chỉ để xem, so sánh hoặc đưa lại vào ô soạn; không bị ghi đè. Sao chép không đồng nghĩa đã gửi hoặc đăng tin.</p>';
      Object.keys(channels).forEach(function(key){
        var v=versions.find(function(x){return x.channel===key;}),snapshots=channelVersionSnapshots(key);
        var currentNo=v?Number(v.version_no):0;
        var restore=c.restoreNotice&&c.restoreNotice.channel===key?findCommunicationVersion(key,c.restoreNotice.versionNo):null;
        var value=restore?restore.body:(v?v.body:(item.original_content||''));
        html+='<div class="nx-comms-channel-card"><h4>'+channels[key]+(v?' · Phiên bản hiện tại '+v.version_no:' · Chưa tạo phiên bản')+'</h4>'
          +(restore?'<div class="notice-box">Đang đưa nội dung Phiên bản '+restore.version_no+' vào ô soạn. Muốn lưu thành phiên bản mới, hãy nhấn “Lưu phiên bản”.</div>':'')
          +'<textarea id="nxCommsChannel_'+key+'" class="form-control" rows="'+(key==='loa'?6:4)+'" maxlength="10000" placeholder="Nội dung dành cho '+channels[key]+'">'+escv(value)+'</textarea>'
          +'<div class="nx-comms-card-actions"><button class="btn btn-primary btn-sm" onclick="saveCommunicationChannel(\''+key+'\')">'+(v?'Lưu phiên bản mới':'Tạo phiên bản')+'</button><button class="btn btn-outline btn-sm" onclick="copyCommunicationChannel(\''+key+'\')">Sao chép</button></div>'
          +'<div class="section-header"><h4>Lịch sử '+channels[key]+'</h4></div>'
          +(snapshots.length?snapshots.slice().sort(function(a,b){return b.version_no-a.version_no;}).map(function(s){
            return '<div class="card" style="padding:9px;margin:7px 0"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>Phiên bản '+s.version_no+(s.version_no===currentNo?' · Hiện tại':'')+'</strong><span class="card-meta">'+dateText(s.created_at||s.updated_at)+'</span></div><div class="nx-comms-card-actions"><button class="btn btn-outline btn-sm" onclick="viewCommunicationVersion(\''+key+'\','+s.version_no+')">Xem nội dung</button><button class="btn btn-outline btn-sm" onclick="compareCommunicationVersion(\''+key+'\','+s.version_no+')">So sánh với hiện tại</button><button class="btn btn-outline btn-sm" onclick="restoreCommunicationVersion(\''+key+'\','+s.version_no+')">Đưa vào ô soạn</button></div></div>';
          }).join(''):'<p class="nx-comms-muted">Chưa có lịch sử phiên bản cho kênh này.</p>');
        if(c.versionPreview&&c.versionPreview.channel===key){
          var preview=findCommunicationVersion(key,c.versionPreview.versionNo);
          if(preview)html+='<div class="card"><div class="section-header"><h4>Nội dung Phiên bản '+preview.version_no+'</h4></div><div class="card-meta">'+channels[key]+' · '+dateText(preview.created_at||preview.updated_at)+'</div><div class="nx-comms-history-pre">'+escv(preview.body)+'</div><div class="nx-comms-card-actions"><button class="btn btn-outline btn-sm" onclick="closeCommunicationVersionDetail()">Đóng phần xem</button></div></div>';
        }
        if(c.versionCompare&&c.versionCompare.channel===key){
          var selected=findCommunicationVersion(key,c.versionCompare.versionNo);
          var previous=snapshots.filter(function(s){return s.version_no<Number(c.versionCompare.versionNo);}).slice(-1)[0];
          var left=selected,right=v?{version_no:currentNo,body:v.body,updated_at:v.updated_at}:null;
          if(selected&&right&&selected.version_no===currentNo){left=previous||null;right={version_no:currentNo,body:v.body,updated_at:v.updated_at};}
          html+='<div class="card"><div class="section-header"><h4>Đối chiếu phiên bản '+(left?left.version_no:'—')+' và '+(right?right.version_no:'—')+'</h4></div>'
            +(left&&right?'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px"><div><strong>Phiên bản '+left.version_no+'</strong><div class="nx-comms-history-pre">'+escv(left.body)+'</div></div><div><strong>Phiên bản '+right.version_no+' · Hiện tại</strong><div class="nx-comms-history-pre">'+escv(right.body)+'</div></div></div>':'<p class="nx-comms-muted">Chưa đủ hai phiên bản khác nhau để so sánh.</p>')
            +'<div class="nx-comms-card-actions"><button class="btn btn-outline btn-sm" onclick="closeCommunicationVersionDetail()">Đóng so sánh</button></div></div>';
        }
        html+='</div>';
      });
    }else html+='<div class="notice-box">Lưu nội dung gốc trước, sau đó mới tạo được các phiên bản theo từng kênh.</div>';
    return html+'<div class="nx-comms-toolbar"><button class="btn btn-outline" onclick="backToCommunicationList()">Đóng nội dung</button></div>';
  };
  function readForm(){
    return {title:document.getElementById('nxCommsTitle')?.value.trim()||'',category:document.getElementById('nxCommsCategory')?.value.trim()||'Chưa phân loại',priority:document.getElementById('nxCommsPriority')?.value||'Bình thường',planned_date:document.getElementById('nxCommsDate')?.value||null,planned_time:document.getElementById('nxCommsTime')?.value||null,location:document.getElementById('nxCommsLocation')?.value.trim()||null,original_content:document.getElementById('nxCommsOriginal')?.value||'',reference_material:document.getElementById('nxCommsReference')?.value||null,editorial_note:document.getElementById('nxCommsEditorial')?.value||null,internal_note:document.getElementById('nxCommsInternal')?.value||null,status:'draft',updated_by:state.user.id};
  }
  window.saveCommunicationContent=async function(status){
    if(!admin())return;var c=C(),row=readForm();if(!row.title){notify('Anh vui lòng nhập tiêu đề nội dung.');return;}
    row.status=status==='completed'?'completed':'draft';
    try{
      var before=c.selectedContent?{title:c.selectedContent.title,category:c.selectedContent.category,priority:c.selectedContent.priority,status:c.selectedContent.status,planned_date:c.selectedContent.planned_date,planned_time:c.selectedContent.planned_time,location:c.selectedContent.location,content_length:(c.selectedContent.original_content||'').length}:null;
      var isNew=!c.selectedId,r;
      if(c.selectedId)r=await client().from('communication_contents').update(row).eq('id',c.selectedId).select('*').single();
      else{row.created_by=state.user.id;r=await client().from('communication_contents').insert(row).select('*').single();}
      if(r.error)throw r.error;c.selectedId=r.data.id;c.selectedContent=r.data;
      var after={title:r.data.title,category:r.data.category,priority:r.data.priority,status:r.data.status,planned_date:r.data.planned_date,planned_time:r.data.planned_time,location:r.data.location,content_length:(r.data.original_content||'').length};
      var auditOk=await auditCommunication(isNew?'TAO_NOI_DUNG_TRUYEN_THONG':'SUA_NOI_DUNG_TRUYEN_THONG',r.data.id,before,after);
      await window.reloadCommunicationData();notify(status==='completed'?'Đã lưu nội dung ở trạng thái Hoàn thiện.':'Đã lưu bản nháp.');communicationAuditWarning(auditOk);
    }catch(e){notify('Chưa lưu được nội dung: '+(e.message||e));}
  };
  window.saveCommunicationChannel=async function(channel){
    if(!admin())return;var c=C();if(!c.selectedId){notify('Anh cần lưu nội dung gốc trước.');return;}
    var field=document.getElementById('nxCommsChannel_'+channel);if(!field)return;
    if(!field.value.trim()){notify('Nội dung phiên bản không được để trống.');return;}
    try{
      var old=c.versions.find(function(x){return x.channel===channel;}),row={content_id:c.selectedId,channel:channel,body:field.value,status:'draft',updated_by:state.user.id};
      if(!old)row.created_by=state.user.id;
      var r=await client().from('communication_channel_versions').upsert(row,{onConflict:'content_id,channel'}).select('*').single();
      if(r.error)throw r.error;
      var auditOk=await auditCommunication('CAP_NHAT_PHIEN_BAN_KENH',c.selectedId,
        old?{channel:channel,version_no:old.version_no,status:old.status,body_length:(old.body||'').length}:null,
        {channel:channel,version_no:r.data.version_no,status:r.data.status,body_length:(r.data.body||'').length});
      var vr=await client().from('communication_channel_versions').select('*').eq('content_id',c.selectedId).order('channel');
      if(vr.error)throw vr.error;c.versions=vr.data||[];await loadCommunicationVersionHistory(c.selectedId);c.restoreNotice=null;c.versionPreview=null;c.versionCompare=null;window.renderCommunicationPanel();notify('Đã lưu phiên bản mới. Lịch sử các phiên bản trước vẫn được giữ nguyên.');communicationAuditWarning(auditOk);
    }catch(e){notify('Chưa lưu được phiên bản: '+(e.message||e));}
  };
  window.copyCommunicationChannel=async function(channel){
    var field=document.getElementById('nxCommsChannel_'+channel);if(!field)return;
    try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(field.value);else{field.focus();field.select();document.execCommand('copy');}notify('Đã sao chép nội dung. Chưa có tin nào được gửi hoặc đăng.');}
    catch(e){notify('Không sao chép tự động được. Anh có thể chọn nội dung và sao chép thủ công.');}
  };
  window.backToCommunicationList=function(){var c=C();c.selectedId=null;c.selectedContent=null;c.versions=[];c.versionHistory=[];c.versionPreview=null;c.versionCompare=null;c.restoreNotice=null;window.renderCommunicationPanel();};
  window.archiveCommunicationContent=async function(id){
    if(!admin()||!confirm('Lưu trữ nội dung này? Nội dung và lịch sử vẫn được giữ lại.'))return;
    var item=C().contents.find(function(x){return x.id===id;});
    var r=await client().from('communication_contents').update({archived_at:new Date().toISOString(),archived_by:state.user.id,updated_by:state.user.id}).eq('id',id);
    if(r.error){notify('Chưa lưu trữ được: '+r.error.message);return;}
    var auditOk=await auditCommunication('LUU_TRU_NOI_DUNG_TRUYEN_THONG',id,{archived_at:item&&item.archived_at||null},{archived_at:true});
    await window.reloadCommunicationData();communicationAuditWarning(auditOk);
  };
  window.restoreCommunicationContent=async function(id){
    if(!admin())return;var r=await client().from('communication_contents').update({archived_at:null,archived_by:null,updated_by:state.user.id}).eq('id',id);
    if(r.error){notify('Chưa khôi phục được: '+r.error.message);return;}
    var auditOk=await auditCommunication('KHOI_PHUC_NOI_DUNG_TRUYEN_THONG',id,{archived_at:true},{archived_at:null});
    await window.reloadCommunicationData();communicationAuditWarning(auditOk);
  };
  window.renderCommunicationTemplates=function(){
    var c=C(),archived=c.templateSection==='archive',rows=c.templates.filter(function(x){return x.id!=='__new__'&&(archived?!!x.archived_at:!x.archived_at);});
    var form=c.templateEditingId?c.templates.find(function(x){return x.id===c.templateEditingId;}):null,editor='';
    if(form)editor='<div class="card"><div class="form-group"><label>Tên mẫu *</label><input id="nxTemplateTitle" class="form-control" maxlength="200" value="'+escv(form.title)+'"/></div><div class="form-group"><label>Loại nội dung</label><input id="nxTemplateCategory" class="form-control" maxlength="100" value="'+escv(form.category||'')+'"/></div><div class="form-group"><label>Kênh áp dụng</label><select id="nxTemplateChannel" class="form-control"><option value="">Dùng chung</option>'+[['loa','Loa truyền thanh'],['zalo','Zalo'],['facebook','Facebook'],['sms','SMS']].map(function(x){return '<option value="'+x[0]+'" '+(form.channel===x[0]?'selected':'')+'>'+x[1]+'</option>';}).join('')+'</select></div><div class="form-group"><label>Mô tả</label><input id="nxTemplateDescription" class="form-control" maxlength="1000" value="'+escv(form.description||'')+'"/></div><div class="form-group"><label>Nội dung mẫu *</label><textarea id="nxTemplateBody" class="form-control" rows="7" maxlength="10000">'+escv(form.template_content||'')+'</textarea></div><div class="nx-comms-toolbar"><button class="btn btn-primary" onclick="saveCommunicationTemplate()">Lưu mẫu</button><button class="btn btn-outline" onclick="cancelCommunicationTemplateEdit()">Hủy</button></div></div>';
    return '<div class="nx-comms-toolbar"><button class="btn btn-primary" onclick="newCommunicationTemplate()">＋ Thêm mẫu</button><button class="btn btn-outline" onclick="reloadCommunicationData()">Tải lại</button></div><div class="nx-comms-section-tabs"><button class="btn '+(!archived?'btn-primary':'btn-outline')+'" onclick="setCommunicationTemplateSection(\'active\')">Đang quản lý ('+c.templates.filter(function(x){return !x.archived_at;}).length+')</button><button class="btn '+(archived?'btn-primary':'btn-outline')+'" onclick="setCommunicationTemplateSection(\'archive\')">Kho lưu trữ ('+c.templates.filter(function(x){return !!x.archived_at;}).length+')</button></div>'+editor
      +(rows.map(function(x){return '<div class="card"><strong>'+escv(x.title)+'</strong><div class="card-meta">'+escv(x.category||'Chưa phân loại')+' · '+escv(x.channel||'Dùng chung')+'</div><div class="card-body">'+escv((x.template_content||'').slice(0,220))+(x.template_content.length>220?'…':'')+'</div><div class="nx-comms-card-actions">'+(archived?'<button class="btn btn-primary btn-sm" onclick="restoreCommunicationTemplate(\''+x.id+'\')">Khôi phục</button>':'<button class="btn btn-primary btn-sm" onclick="useCommunicationTemplate(\''+x.id+'\')">Dùng mẫu</button><button class="btn btn-outline btn-sm" onclick="editCommunicationTemplate(\''+x.id+'\')">Sửa mẫu</button><button class="btn btn-outline btn-sm" onclick="archiveCommunicationTemplate(\''+x.id+'\')">Lưu trữ</button>')+'</div></div>';}).join('')||'<p class="card-meta">Chưa có mẫu trong khu vực này.</p>');
  };
  window.setCommunicationTemplateSection=function(s){var c=C();c.templateSection=s==='archive'?'archive':'active';c.templateEditingId=null;window.renderCommunicationPanel();};
  window.newCommunicationTemplate=function(){var c=C();c.templates.unshift({id:'__new__',title:'',category:'Chưa phân loại',channel:null,description:'',template_content:''});c.templateEditingId='__new__';window.renderCommunicationPanel();};
  window.editCommunicationTemplate=function(id){C().templateEditingId=id;window.renderCommunicationPanel();};
  window.cancelCommunicationTemplateEdit=function(){var c=C();if(c.templateEditingId==='__new__')c.templates=c.templates.filter(function(x){return x.id!=='__new__';});c.templateEditingId=null;window.renderCommunicationPanel();};
  window.saveCommunicationTemplate=async function(){
    if(!admin())return;var c=C(),id=c.templateEditingId,title=document.getElementById('nxTemplateTitle')?.value.trim()||'',body=document.getElementById('nxTemplateBody')?.value||'';
    if(!title||!body.trim()){notify('Tên mẫu và nội dung mẫu là bắt buộc.');return;}
    var row={title:title,category:document.getElementById('nxTemplateCategory')?.value.trim()||'Chưa phân loại',channel:document.getElementById('nxTemplateChannel')?.value||null,description:document.getElementById('nxTemplateDescription')?.value||null,template_content:body,updated_by:state.user.id};
    try{
      var oldTemplate=id==='__new__'?null:c.templates.find(function(x){return x.id===id;});
      var r;if(id==='__new__'){row.created_by=state.user.id;r=await client().from('communication_templates').insert(row).select('*').single();}else r=await client().from('communication_templates').update(row).eq('id',id).select('*').single();
      if(r.error)throw r.error;
      var auditOk=await auditCommunication(id==='__new__'?'TAO_MAU_TRUYEN_THONG':'SUA_MAU_TRUYEN_THONG',r.data.id,
        oldTemplate?{title:oldTemplate.title,category:oldTemplate.category,channel:oldTemplate.channel}:null,
        {title:r.data.title,category:r.data.category,channel:r.data.channel,content_length:(r.data.template_content||'').length});
      c.templateEditingId=null;await window.reloadCommunicationData();window.switchCommunicationTab('templates');notify('Đã lưu mẫu. Mẫu gốc được giữ riêng trong thư viện.');communicationAuditWarning(auditOk);
    }
    catch(e){notify('Chưa lưu được mẫu: '+(e.message||e));}
  };
  window.archiveCommunicationTemplate=async function(id){
    if(!admin()||!confirm('Lưu trữ mẫu này? Mẫu gốc và lịch sử vẫn được giữ.'))return;
    var item=C().templates.find(function(x){return x.id===id;});
    var r=await client().from('communication_templates').update({archived_at:new Date().toISOString(),archived_by:state.user.id,updated_by:state.user.id}).eq('id',id);
    if(r.error){notify('Chưa lưu trữ được mẫu: '+r.error.message);return;}
    var auditOk=await auditCommunication('LUU_TRU_MAU_TRUYEN_THONG',id,{archived_at:item&&item.archived_at||null},{archived_at:true});
    await window.reloadCommunicationData();communicationAuditWarning(auditOk);
  };
  window.restoreCommunicationTemplate=async function(id){
    if(!admin())return;var r=await client().from('communication_templates').update({archived_at:null,archived_by:null,updated_by:state.user.id}).eq('id',id);
    if(r.error){notify('Chưa khôi phục được mẫu: '+r.error.message);return;}
    var auditOk=await auditCommunication('KHOI_PHUC_MAU_TRUYEN_THONG',id,{archived_at:true},{archived_at:null});
    await window.reloadCommunicationData();communicationAuditWarning(auditOk);
  };
  window.useCommunicationTemplate=async function(id){
    if(!admin())return;var c=C(),t=c.templates.find(function(x){return x.id===id;});if(!t)return;
    try{
      var r=await client().from('communication_contents').insert({title:t.title,category:t.category||'Chưa phân loại',original_content:t.template_content,status:'draft',created_by:state.user.id,updated_by:state.user.id}).select('*').single();
      if(r.error)throw r.error;
      var auditOk=await auditCommunication('TAO_NOI_DUNG_TU_MAU',r.data.id,null,{template_id:id,title:r.data.title,status:r.data.status,content_length:(r.data.original_content||'').length});
      c.selectedId=r.data.id;c.selectedContent=r.data;c.versions=[];c.tab='compose';await window.reloadCommunicationData();window.switchCommunicationTab('compose');notify('Đã tạo bản nội dung độc lập từ mẫu. Mẫu gốc không bị thay đổi.');communicationAuditWarning(auditOk);
    }
    catch(e){notify('Chưa tạo được nội dung từ mẫu: '+(e.message||e));}
  };
  function historyField(label,value){
    if(value===null||value===undefined||value==='')return '';
    return '<div style="margin:7px 0"><strong>'+escv(label)+'</strong>'
      +'<div class="nx-comms-history-pre">'+escv(String(value))+'</div></div>';
  }
  function renderCommunicationSnapshot(data){
    if(!data||typeof data!=='object')return '<p class="nx-comms-muted">Không có dữ liệu ở mốc này.</p>';
    var channelNames={loa:'Loa truyền thanh',zalo:'Zalo',facebook:'Facebook',sms:'SMS'};
    if(typeof data.body==='string'){
      return '<div class="card-meta">'+escv(channelNames[data.channel]||data.channel||'Kênh')+
        (data.version_no?' · Phiên bản '+escv(data.version_no):'')+
        (data.status?' · '+(data.status==='draft'?'Bản nháp':'Hoàn thiện'):'')+'</div>'
        +historyField('Toàn bộ nội dung',data.body);
    }
    if(typeof data.original_content==='string'){
      return historyField('Tiêu đề',data.title)+historyField('Loại nội dung',data.category)
        +historyField('Mức độ ưu tiên',data.priority)+historyField('Trạng thái',data.status)
        +historyField('Ngày dự kiến',data.planned_date)+historyField('Thời gian',data.planned_time)
        +historyField('Địa điểm',data.location)+historyField('Nội dung gốc',data.original_content)
        +historyField('Tài liệu tham khảo',data.reference_material)
        +historyField('Ghi chú biên tập',data.editorial_note)
        +historyField('Ghi chú nội bộ',data.internal_note);
    }
    if(typeof data.template_content==='string'){
      return historyField('Tên mẫu',data.title)+historyField('Loại nội dung',data.category)
        +historyField('Kênh áp dụng',data.channel?channelNames[data.channel]||data.channel:'Dùng chung')
        +historyField('Mô tả',data.description)+historyField('Nội dung mẫu',data.template_content);
    }
    var labels={title:'Tiêu đề',category:'Loại nội dung',priority:'Mức độ ưu tiên',status:'Trạng thái',
      channel:'Kênh',version_no:'Số phiên bản',body:'Nội dung',planned_date:'Ngày dự kiến',
      planned_time:'Thời gian',location:'Địa điểm',original_content:'Nội dung gốc',
      reference_material:'Tài liệu tham khảo',editorial_note:'Ghi chú biên tập',
      internal_note:'Ghi chú nội bộ',description:'Mô tả',template_content:'Nội dung mẫu'};
    var skip={id:true,content_id:true,created_by:true,updated_by:true,created_at:true,updated_at:true,
      archived_by:true,archived_at:true};
    return Object.keys(data).filter(function(k){return !skip[k]&&data[k]!==null&&data[k]!=='';})
      .map(function(k){
        var value=data[k];
        if(value&&typeof value==='object')value=Array.isArray(value)?value.join(', '):Object.keys(value).map(function(sub){return sub+': '+String(value[sub]);}).join('\n');
        return historyField(labels[k]||k.replace(/_/g,' '),value);
      }).join('')||'<p class="nx-comms-muted">Không có trường nội dung để hiển thị.</p>';
  }
  window.renderCommunicationHistory=async function(){
    if(!admin())return;var el=document.getElementById('nxCommsPanel');if(!el)return;el.innerHTML='<p class="card-meta">Đang tải lịch sử...</p>';
    var r=await client().from('communication_history').select('*').order('created_at',{ascending:false}).limit(100);
    if(r.error){el.innerHTML='<div class="notice-box">Không tải được lịch sử: '+escv(r.error.message)+'</div>';return;}
    var rows=r.data||[];
    el.innerHTML='<div class="nx-comms-toolbar"><button class="btn btn-outline" onclick="renderCommunicationHistory()">Tải lại lịch sử</button></div>'
      +(rows.map(function(x){
        var after=x.after_data||{},typeLabels={content:'Nội dung gốc',channel_version:'Phiên bản theo kênh',template:'Thư viện mẫu'};
        var subject=after.title||((after.channel?({loa:'Loa truyền thanh',zalo:'Zalo',facebook:'Facebook',sms:'SMS'}[after.channel]||after.channel):''));
        if(after.version_no)subject+=(subject?' · ':'')+'Phiên bản '+after.version_no;
        return '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>'+escv(typeLabels[x.entity_type]||'Nội dung')+'</strong><span class="card-meta">'+dateText(x.created_at)+'</span></div>'
          +'<div class="card-meta">'+(x.action==='created'?'Tạo mới':'Chỉnh sửa')+' · '+escv(subject||'Bản ghi')+'</div>'
          +(x.before_data?'<details><summary>Toàn bộ nội dung trước chỉnh sửa</summary>'+renderCommunicationSnapshot(x.before_data)+'</details>':'')
          +'<details><summary>Toàn bộ nội dung sau chỉnh sửa</summary>'+renderCommunicationSnapshot(after)+'</details></div>';
      }).join('')||'<p class="card-meta">Chưa có lịch sử soạn tin.</p>');
  };
  window.renderCommunicationHelp=function(){
    return '<div class="card"><h3>Hướng dẫn sử dụng</h3><p class="card-body"><strong>1. Soạn nội dung:</strong> Tạo nội dung gốc, lưu bản nháp hoặc đánh dấu hoàn thiện.</p><p class="card-body"><strong>2. Phiên bản theo kênh:</strong> Sau khi lưu nội dung gốc, tạo và chỉnh sửa riêng bản dành cho Loa truyền thanh, Zalo, Facebook hoặc SMS.</p><p class="card-body"><strong>3. Thư viện mẫu:</strong> Lưu mẫu dùng chung. Chọn “Dùng mẫu” để tạo một nội dung mới độc lập; chỉnh sửa bản sao không làm thay đổi mẫu gốc.</p><p class="card-body"><strong>4. Lịch sử:</strong> Hệ thống tự lưu toàn bộ dữ liệu trước và sau mỗi lần tạo hoặc chỉnh sửa. Mở chi tiết để xem đầy đủ, không cắt ngắn.</p><p class="card-body"><strong>5. Lưu trữ:</strong> Nội dung và mẫu có thể khôi phục; không xóa vĩnh viễn.</p><div class="notice-box">Sao chép chỉ sao chép văn bản. Ứng dụng không tự gửi SMS, không tự đăng Facebook/Zalo và không tự phát loa.</div></div>';
  };
})();