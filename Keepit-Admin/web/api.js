import {createClient} from '@supabase/supabase-js';
import {DEPLOYMENT} from './deployment.js';
export function validateConfig(input){
 const url=new URL(input.url.trim());
 if(url.protocol!=='https:'||!/^[-a-z0-9]+\.supabase\.co$/.test(url.hostname)||url.port||url.username||url.password||url.search||url.hash||!['','/'].includes(url.pathname))throw Error('config_url');
 const key=input.key.trim();
 if(key.startsWith('sb_secret_')||key.length>5000)throw Error('config_key');
 if(!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)){
  let payload;try{payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{throw Error('config_key')}
  if(key.split('.').length!==3||payload.role!=='anon')throw Error('config_key');
 }
 if(input.confirmed!==true&&input.staging!==true)throw Error('confirmation_required');
 return {url:url.origin,key,confirmed:true};
}
export function readConfig(){try{return validateConfig(DEPLOYMENT)}catch{return null}}
export function connect(config){return createClient(config.url,config.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:sessionStorage,storageKey:'keepit-admin-'+new URL(config.url).hostname},global:{headers:{'X-Client-Info':'keepit-admin-web-0.2.21'}}})}
const messages={
 PGRST202:'Thiếu RPC hoặc schema cache chưa cập nhật. Quản lý quản trị viên cần migration 013; «Cho dùng thử lại» cần 012; dùng thử Ultra cần 011; xoá/khôi phục tài khoản cần 010; khoá tài khoản cần 007; đổi gói thủ công cần 005. Cài rồi tải lại.',
 admin_owner_required:'Chỉ Chủ hệ thống được sửa catalog gói.',invalid_plan:'Dữ liệu gói không hợp lệ.',invalid_quotas:'Hạn mức phải là số nguyên từ 0 đến 100.000.000 hoặc không giới hạn.',originals_requires_sync:'Cần bật đồng bộ dữ liệu trước khi bật đồng bộ tệp gốc.',lesson_max_five_minutes:'Thời lượng bài phải từ 1 đến 5 phút.',daily_exceeds_monthly:'Hạn mức ngày không được lớn hơn hạn mức tháng.',plan_conflict:'Catalog đã được sửa ở phiên khác. Tải lại catalog rồi kiểm tra lại trước khi lưu.',
 too_many_users:'Có quá nhiều kết quả. Thu hẹp bộ lọc: tối đa 1.000 người cho chiến dịch, 10.000 dòng cho CSV.',too_many_emails:'Mỗi lần dán tối đa 200 email.',session_changed:'Phiên đã thay đổi, yêu cầu cũ đã dừng.',email_not_confirmed:'Email chưa được xác minh. Kiểm tra hộp thư hoặc dùng đúng tài khoản Google.',
 config_url:'Nhập Project URL dạng https://<project-ref>.supabase.co, không phải URL dashboard.',config_key:'Chỉ dùng publishable key hoặc anon key. Không nhập secret/service-role key.',confirmation_required:'Hãy xác nhận bạn cho phép kết nối project Keepit.',
 admin_forbidden:'Tài khoản chưa được cấp quyền admin hoặc đã bị khóa. Không tự gán quyền trong trình duyệt.',admin_mfa_required:'Phiên admin cần xác thực MFA. Hãy đăng nhập và xác minh lại.',
 verified_login_required:'Cần tài khoản đã xác minh email.',login_required:'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',reason_required:'Nhập lý do thay đổi (1–400 ký tự).',invalid_end:'Ngày hết hạn phải ở tương lai.',
 idempotency_mismatch:'Yêu cầu này đã được dùng với dữ liệu khác. Mở lại biểu mẫu để tạo yêu cầu mới.',not_found:'Không tìm thấy đối tượng hoặc bạn không có quyền truy cập.',gift_unavailable:'Quà đã hết hạn hoặc bị thu hồi.',email_unverified:'Email chưa được xác minh.',ultra_unlimited:'Đã có Ultra không thời hạn.',claimed_within_90_days:'Đã nhận quà thành công trong 90 ngày.',gift_pending:'Đã có quà chờ nhận.',
 invalid_date_range:'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',invalid_filters:'Bộ lọc không hợp lệ.',invalid_campaign:'Chiến dịch cần 1–1.000 tài khoản và thời hạn 2/3 ngày.',unknown_user:'Có tài khoản không còn tồn tại. Hãy làm mới danh sách.',manual_only:'Chỉ thu hồi quyền thủ công qua thao tác này.',note_required:'Nhập nội dung bổ sung tối đa 1.000 ký tự.',
 account_banned:'Tài khoản đã bị khoá.',invalid_ban_duration:'Thời hạn khoá chỉ gồm 1, 7, 30 ngày hoặc vĩnh viễn.',moderation_self:'Không thể khoá hoặc xoá chính tài khoản của bạn.',moderation_admin_target:'Đây là tài khoản quản trị. Gỡ quyền quản trị trước khi khoá hoặc xoá.',owner_delete_required:'Chỉ Chủ hệ thống được xoá, khôi phục hoặc bỏ chặn tài khoản.',owner_trial_required:'Chỉ Chủ hệ thống được chỉnh dùng thử Ultra.',invalid_trial_days:'Số ngày dùng thử phải từ 1 đến 30.',account_pending_deletion:'Tài khoản đang chờ xoá.',account_deleted:'Tài khoản đã bị xoá.',invalid_pagination:'Trang hoặc từ khoá tìm kiếm không hợp lệ.',delete_confirm_mismatch:'Email xác nhận không khớp tài khoản cần xoá.',invalid_request:'Yêu cầu không hợp lệ. Đóng và mở lại biểu mẫu.',
 team_owner_required:'Chỉ Chủ hệ thống được quản lý đội ngũ quản trị.',team_self:'Không thể tự thay đổi quyền của chính bạn.',team_owner_target:'Không thể sửa Chủ hệ thống. Dùng «Chuyển quyền chủ».',invalid_email:'Email không hợp lệ.',invalid_admin_role:'Vai trò chỉ gồm Quản trị gói hoặc Hỗ trợ · chỉ đọc.',already_member:'Email này đã là quản trị viên.',invite_target_blocked:'Tài khoản này đang bị khoá hoặc đang chờ xoá, không thể mời.',invite_exists:'Email này đã có lời mời đang chờ. Huỷ lời mời cũ nếu muốn tạo lại.',invite_not_found:'Không tìm thấy lời mời. Hãy tải lại trang.',invalid_team_action:'Thao tác không hợp lệ. Đóng và mở lại.',transfer_confirm_mismatch:'Email xác nhận không khớp người nhận.',transfer_target_disabled:'Người nhận đang bị khoá quyền Admin.',transfer_mfa_required:'Người nhận phải bật MFA (TOTP) trước khi nhận quyền chủ.',
 Invalid_login_credentials:'Email hoặc mật khẩu không đúng.',invalid_credentials:'Email hoặc mật khẩu không đúng.',mfa_verification_failed:'Mã MFA chưa đúng hoặc đã hết hạn.',over_request_rate_limit:'Quá nhiều yêu cầu. Hãy đợi rồi thử lại.'
};
export function errorText(error){
 const code=String(error?.code||'');const msg=String(error?.message||error||'');
 if(messages[code])return messages[code];if(messages[msg])return messages[msg];
 if(code==='PGRST202'||msg.includes('Could not find the function'))return 'Backend chưa đủ migration 001 + 002 hoặc schema cache chưa cập nhật. Chưa có dữ liệu thật để hiển thị.';
 if(code==='PGRST301'||code==='bad_jwt'||error?.status===401)return 'Phiên đăng nhập không hợp lệ hoặc hết hạn. Hãy đăng nhập lại.';
 if(msg.includes('fetch')||msg.includes('network')||msg.includes('Network'))return 'Không kết nối được Supabase. Kiểm tra mạng và cấu hình rồi thử lại.';
 return 'Không thực hiện được yêu cầu. Kiểm tra cấu hình/quyền và thử lại; không gửi token hoặc lỗi SQL thô qua chat.';
}
export const blockText=code=>code?messages[code]||'Chưa đủ điều kiện':'Đủ điều kiện';
export async function rpc(client,name,args={}){const {data,error}=await client.rpc(name,args);if(error)throw error;return data}
export function csvCell(value){let text=String(value??'');if(/^\s*[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"'}
