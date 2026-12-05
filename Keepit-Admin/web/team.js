// 0.2.19 (SQL013): real admin team. Only the owner manages; the server enforces every rule
// (team_owner_required, team_self, team_owner_target, single owner, TOTP for transfer, reason + audit).
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const when=x=>x?new Date(x).toLocaleString('vi-VN'):'—';
const danger=html=>html.replace('class="btn ','class="btn danger ');
const day=x=>x?new Date(x).toLocaleDateString('vi-VN'):'—';
export const teamRoles={owner:'Chủ hệ thống',manager:'Quản trị gói',support:'Hỗ trợ · chỉ đọc'};
// Rows mirror the server checks in SQL001–013 (require_admin(true) blocks support; r<>'owner' checks).
export const permissionRows=[
 ['Xem người dùng, nhật ký, đội ngũ quản trị',1,1,1],
 ['Đổi gói thủ công, tặng quà / chiến dịch, thu hồi quà',1,1,0],
 ['Khoá / mở khoá tài khoản (1, 7, 30 ngày, vĩnh viễn)',1,1,0],
 ['Ghi bổ sung vào nhật ký',1,1,0],
 ['Xoá, khôi phục, bỏ chặn tài khoản; cho dùng thử lại',1,0,0],
 ['Sửa catalog gói & hạn mức; cài đặt dùng thử Ultra',1,0,0],
 ['Mời / đổi vai trò / khoá / gỡ quản trị viên, đặt lại MFA, chuyển quyền chủ',1,0,0]
];
export function teamPhoto(x){try{const u=new URL(x||'');return u.protocol==='https:'&&u.hostname==='lh3.googleusercontent.com'&&!u.port&&!u.username&&!u.password?u.href:''}catch{return ''}}
export function teamInitials(name,email){const n=String(name||'').trim(),w=n.split(/\s+/).filter(Boolean);return ((w.length>1?Array.from(w[0])[0]+Array.from(w.at(-1))[0]:Array.from(n).slice(0,2).join(''))||String(email||'AD').slice(0,2)).toLocaleUpperCase()}
export function teamAvatar(m){const p=teamPhoto(m.avatar_url),i=teamInitials(m.name,m.email);return p?`<img src="${esc(p)}" alt="" referrerpolicy="no-referrer" data-initials="${esc(i)}">`:esc(i)}
export function memberStatus(m){return m.enabled?'<span class="badge team-ok">Hoạt động</span>':'<span class="badge team-off">Đã khoá quyền Admin</span>'}
export function inviteState(i,now=Date.now()){return new Date(i.expires_at).getTime()<=now?'expired':'pending'}
export function inviteMessage(i,origin){return `Bạn được mời làm quản trị viên Keepit (${teamRoles[i.role]||i.role}). Mở ${origin}/ , chọn «Tiếp tục với Google» bằng đúng tài khoản ${i.email}, rồi cài mã xác thực 2 lớp (TOTP) theo hướng dẫn. Lời mời hết hạn lúc ${when(i.expires_at)}.`}
function matrix(){return `<div class="rolegrid"><div></div><b>${teamRoles.owner}</b><b>${teamRoles.manager}</b><b>${teamRoles.support}</b>${permissionRows.map(([t,...v])=>`<span>${esc(t)}</span>${v.map(x=>x?'<span class="positive">Có</span>':'<span class="muted">Không</span>').join('')}`).join('')}</div>`}
export function teamPageHTML(t,{heading,notice,button,me,now=Date.now()}){
 const can=!!t?.can_manage;
 if(!t)return heading('Quản trị viên & phân quyền','Quản lý người vận hành, vai trò và MFA.')+notice('<b>Cần chạy SQL013.</b> Backend chưa có chức năng quản lý đội ngũ (migration 013). Chạy SQL013 trong Supabase SQL Editor rồi tải lại trang.')+`<section class="card"><div class="cardtitle"><h2>Đội ngũ quản trị</h2><span class="badge">Bạn: ${esc(teamRoles[me.role]||me.role)}</span></div><div class="adminlist"><article class="adminrow"><span class="avatar">${me.avatar}</span><div><b>${esc(me.name||me.email)} <span class="sub">(bạn)</span></b><small>${me.name?esc(me.email)+' · ':''}Phiên hiện tại</small></div><div><b>${esc(teamRoles[me.role]||me.role)}</b><small>MFA đã xác minh</small></div><span></span></article></div></section>`+`<section class="card" style="margin-top:20px"><div class="cardtitle"><h2>Phân quyền</h2></div><div class="cardbody">${matrix()}</div></section>`;
 const members=t.members||[],invites=t.invites||[];
 const owner=members.find(m=>m.role==='owner');
 const actions=can?button('Chuyển quyền chủ','id="transferOwner"',false,'crown')+button('Mời quản trị viên','id="inviteAdmin"',true,'plus'):'';
 const rows=members.map(m=>`<article class="adminrow${m.enabled?'':' team-disabled'}"><span class="avatar">${m.is_me?me.avatar:teamAvatar(m)}</span><div><b>${esc(m.name||m.email)}${m.is_me?' <span class="sub">(bạn)</span>':''}</b><small>${m.name?esc(m.email)+' · ':''}Thêm ${day(m.created_at)}${m.added_by?' bởi '+esc(m.added_by):m.role==='owner'?' · tài khoản khởi tạo':''}</small></div><div><b>${esc(teamRoles[m.role]||m.role)}</b><small>${memberStatus(m)} <span class="badge ${m.mfa?'team-ok':'team-warn'}">MFA ${m.mfa?'đã bật':'chưa bật'}</span></small><small>${m.last_seen_at?'Dùng Admin lần cuối '+when(m.last_seen_at):'Chưa dùng Admin'}</small></div>${can&&!m.is_me&&m.role!=='owner'?button('Quản lý',`data-member="${esc(m.user_id)}"`,false,'arrow'):'<span></span>'}</article>`).join('');
 const inv=invites.map(i=>{const ex=inviteState(i,now)==='expired';return `<article class="adminrow team-invite"><span class="avatar">${icon_mail}</span><div><b>${esc(i.email)}</b><small>Mời ${day(i.created_at)}${i.invited_by?' bởi '+esc(i.invited_by):''}${i.reason?' · '+esc(i.reason):''}</small></div><div><b>${esc(teamRoles[i.role]||i.role)}</b><small>${ex?'<span class="badge team-off">Hết hạn</span> '+when(i.expires_at):'<span class="badge team-warn">Chờ nhận</span> hết hạn '+when(i.expires_at)}</small><small>${i.has_account?'Email đã có tài khoản Keepit':'Email chưa từng đăng nhập Keepit'}</small></div>${can?`<span class="team-actions">${ex?button('Mời lại',`data-reinvite="${esc(i.id)}"`,false,'reset'):button('Sao chép lời nhắn',`data-copyinvite="${esc(i.id)}"`,false,'mail')}${button('Huỷ',`data-cancelinvite="${esc(i.id)}"`,false,'close')}</span>`:'<span></span>'}</article>`}).join('');
 const sub=can?'Mời người vận hành, đổi vai trò, khoá quyền, đặt lại MFA và chuyển quyền chủ. Mọi thay đổi cần lý do và được ghi nhật ký.':'Chỉ Chủ hệ thống quản lý đội ngũ. Bạn xem được danh sách và phân quyền.';
 return heading('Quản trị viên & phân quyền',sub,actions)
  +notice(can?'Lời mời <b>không gửi email tự động</b>: sau khi tạo, hãy gửi đường dẫn Admin cho người được mời. Họ đăng nhập Google bằng đúng email được mời và cài TOTP thì trở thành quản trị viên. Khoá / gỡ / đặt lại MFA chỉ ảnh hưởng quyền Admin; tài khoản Keepit của họ vẫn dùng extension bình thường.':'Chủ hệ thống hiện tại: <b>'+esc(owner?.name||owner?.email||'—')+'</b>. Liên hệ Chủ hệ thống nếu cần đổi vai trò hoặc đặt lại MFA.')
  +`<section class="card"><div class="cardtitle"><h2>Đội ngũ quản trị</h2><span class="badge">${members.length} người · Bạn: ${esc(teamRoles[t.role]||t.role)}</span></div><div class="adminlist">${rows}</div></section>`
  +(invites.length||can?`<section class="card" style="margin-top:20px"><div class="cardtitle"><h2>Lời mời</h2><span class="badge">${invites.filter(i=>inviteState(i,now)==='pending').length} đang chờ</span></div>${invites.length?`<div class="adminlist">${inv}</div>`:'<div class="cardbody"><p class="smallnote">Chưa có lời mời nào. Lời mời có hạn 7 ngày; lời mời hết hạn được giữ ở đây 30 ngày để mời lại.</p></div>'}</section>`:'')
  +`<section class="card" style="margin-top:20px"><div class="cardtitle"><h2>Phân quyền</h2><span class="badge">Kiểm tra phía server</span></div><div class="cardbody">${matrix()}<p class="smallnote">Bảng này khớp với kiểm tra quyền trong cơ sở dữ liệu; giao diện chỉ ẩn nút, server luôn từ chối thao tác vượt quyền. Luôn có đúng một Chủ hệ thống; muốn đổi thì dùng «Chuyển quyền chủ».</p></div></section>`;
}
const icon_mail='<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v16H4zM4 6l8 7 8-7"/></svg>';
export function memberPanelHTML(m,{button}){
 return `<div class="team-panel"><div class="account-line"><span class="avatar">${teamAvatar(m)}</span><span><b>${esc(m.name||m.email)}</b><small>${esc(m.email)}</small></span></div>
<div class="summaryline"><span>Vai trò</span><strong>${esc(teamRoles[m.role]||m.role)}</strong></div><div class="summaryline"><span>Trạng thái</span><strong>${m.enabled?'Hoạt động':'Đã khoá quyền Admin'}</strong></div><div class="summaryline"><span>MFA (TOTP)</span><strong>${m.mfa?'Đã bật':'Chưa bật'}</strong></div><div class="summaryline"><span>Dùng Admin lần cuối</span><strong>${when(m.last_seen_at)}</strong></div>
<form id="teamForm" novalidate><label class="field">Lý do * <small>(bắt buộc cho mọi thao tác, ghi vào nhật ký)</small><textarea id="teamReason" required maxlength="400"></textarea></label>
<h3 class="team-h">Đổi vai trò</h3><div class="team-inline"><select id="teamRole" aria-label="Vai trò mới"><option value="manager" ${m.role==='manager'?'selected':''}>${teamRoles.manager}</option><option value="support" ${m.role==='support'?'selected':''}>${teamRoles.support}</option></select>${button('Lưu vai trò','type="button" id="teamRoleSave" data-team="role" disabled',true,'check')}</div>
<h3 class="team-h">Quyền Admin</h3><p class="smallnote">${m.enabled?'Khoá: người này không vào được Admin cho đến khi bạn mở lại. Tài khoản Keepit vẫn dùng bình thường.':'Mở lại: người này vào Admin lại với vai trò hiện tại.'}</p>${m.enabled?button('Khoá quyền Admin','type="button" data-team="disable"',false,'lock'):button('Mở lại quyền Admin','type="button" data-team="enable"',false,'unlock')}
<h3 class="team-h">Đặt lại MFA</h3><p class="smallnote">Dùng khi họ mất điện thoại. Xoá ứng dụng xác thực đã đăng ký; lần đăng nhập Admin kế tiếp họ phải quét mã QR mới.</p>${button('Đặt lại MFA',`type="button" data-team="reset_mfa" ${m.mfa?'':'disabled title="Chưa bật MFA"'}`,false,'reset')}
<h3 class="team-h">Gỡ khỏi đội ngũ</h3><p class="smallnote">Xoá hẳn quyền Admin. Muốn cho quay lại phải mời lại. Nhật ký cũ được giữ nguyên.</p>${danger(button('Gỡ khỏi đội ngũ','type="button" data-team="remove"',false,'userx'))}
<p class="smallnote" id="teamHint" role="status" aria-live="polite"></p></form></div>`;
}
export function invitePanelHTML(prefill,{button}){
 const p=prefill||{};
 return `<form id="inviteForm" novalidate><p class="smallnote">Không gửi email tự động. Sau khi tạo, bạn sao chép lời nhắn và gửi cho người được mời.</p><label class="field">Email Google của người được mời *<input id="inviteEmail" type="email" required maxlength="254" autocomplete="off" value="${esc(p.email||'')}"></label>
<label class="field">Vai trò *<select id="inviteRole"><option value="support" ${p.role!=='manager'?'selected':''}>${teamRoles.support}</option><option value="manager" ${p.role==='manager'?'selected':''}>${teamRoles.manager}</option></select></label>
<label class="field">Lý do *<textarea id="inviteReason" required maxlength="400"></textarea></label><p class="smallnote">Lời mời có hạn 7 ngày. Người được mời trở thành quản trị viên khi đăng nhập Google bằng đúng email này và cài TOTP.</p>
${button('Tạo lời mời','type="submit" id="inviteSave" disabled',true,'plus')}</form>`;
}
export function inviteCreatedHTML(i,origin,{button}){return `<div class="team-panel">${`<div class="notice"><span><b>Đã tạo lời mời cho ${esc(i.email)}</b> (${esc(teamRoles[i.role]||i.role)}), hết hạn ${when(i.expires_at)}.</span></div>`}<label class="field">Lời nhắn gửi người được mời<textarea id="inviteMessage" readonly rows="6">${esc(inviteMessage(i,origin))}</textarea></label>${button('Sao chép lời nhắn','type="button" id="copyInviteMessage"',true,'mail')}</div>`}
export function transferCandidates(t){return (t?.members||[]).filter(m=>m.role!=='owner'&&!m.is_me)}
export function transferPanelHTML(t,{button}){
 const list=transferCandidates(t),ok=list.filter(m=>m.enabled&&m.mfa);
 return `<form id="transferForm" novalidate><div class="notice"><span><b>Luôn chỉ có một Chủ hệ thống.</b> Người nhận trở thành Chủ hệ thống; bạn chuyển thành ${teamRoles.manager}. Chỉ chủ mới có thể chuyển lại.</span></div>
<label class="field">Người nhận *<select id="transferTarget"><option value="">Chọn quản trị viên…</option>${list.map(m=>`<option value="${esc(m.user_id)}" data-email="${esc(m.email)}" ${m.enabled&&m.mfa?'':'disabled'}>${esc((m.name?m.name+' · ':'')+m.email)}${!m.enabled?' (đã khoá)':!m.mfa?' (chưa bật MFA)':''}</option>`).join('')}</select></label>
${ok.length?'':'<p class="smallnote">Chưa có quản trị viên nào đang hoạt động và đã bật MFA để nhận quyền.</p>'}
<label class="field">Gõ lại email người nhận để xác nhận *<input id="transferEmail" type="email" autocomplete="off" maxlength="254"></label>
<label class="field">Lý do *<textarea id="transferReason" required maxlength="400"></textarea></label>
${danger(button('Chuyển quyền chủ','type="submit" id="transferSave" disabled',false,'crown'))}</form>`;
}
