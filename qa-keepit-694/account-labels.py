from pathlib import Path
import json
entries={
'accountRefresh':('Refresh plan','Làm mới gói','요금제 새로고침'),
'accountCatalog':('Plan limits','Hạn mức của gói','요금제 한도'),
'accountNoEnforcement':('These are catalog limits, not measured usage. Usage enforcement and sync restrictions are not enabled in this release.','Đây là hạn mức catalog, không phải lượng đã dùng. Bản này chưa chặn usage hoặc đồng bộ theo gói.','카탈로그 한도이며 실제 사용량이 아닙니다. 이 버전에서는 사용량 및 동기화 제한을 적용하지 않습니다.'),
'accountGifts':('Your gifts','Quà dành cho bạn','내 선물'),
'accountUnavailable':('Plan unavailable — refresh to retry','Chưa tải được gói — bấm làm mới để thử lại','요금제를 불러올 수 없습니다. 새로고침하세요'),
'accountSignIn':('Sign in to view your plan and gifts.','Đăng nhập để xem gói và quà của bạn.','요금제와 선물을 보려면 로그인하세요.'),
'accountNoExpiry':('No expiry','Không hết hạn','만료 없음'),
'accountPlanInfo':('{source} · {expiry}','{source} · {expiry}','{source} · {expiry}'),
'accountSource_default':('Default','Mặc định','기본'),
'accountSource_manual':('Granted by admin','Quản trị viên cấp','관리자 부여'),
'accountSource_paid':('Paid plan','Thanh toán','결제'),
'accountSource_trial':('Trial','Dùng thử','체험'),
'accountSource_gift':('Gift','Quà tặng','선물'),
'accountQuotaPdf':('PDF exports / day','Xuất PDF / ngày','PDF 내보내기 / 일'),
'accountQuotaOcr':('OCR pages / day','Trang OCR / ngày','OCR 페이지 / 일'),
'accountQuotaTranslateDay':('Translation characters / day','Ký tự dịch / ngày','번역 글자 / 일'),
'accountQuotaTranslateMonth':('Translation characters / month','Ký tự dịch / tháng','번역 글자 / 월'),
'accountQuotaTtsDay':('Online TTS characters / day','Ký tự TTS online / ngày','온라인 TTS 글자 / 일'),
'accountQuotaTtsMonth':('Online TTS characters / month','Ký tự TTS online / tháng','온라인 TTS 글자 / 월'),
'accountQuotaLessons':('Dictation / Shadowing lessons per type / day','Bài Dictation / Shadowing mỗi loại / ngày','Dictation / Shadowing 유형별 수업 / 일'),
'accountQuotaLessonMax':('Maximum minutes / lesson','Số phút tối đa / bài','최대 분 / 수업'),
'accountQuotaAiDay':('AI scoring minutes / day','Phút chấm AI / ngày','AI 평가 분 / 일'),
'accountQuotaAiMonth':('AI scoring minutes / month','Phút chấm AI / tháng','AI 평가 분 / 월'),
'accountSyncData':('Learning data sync entitlement','Quyền đồng bộ dữ liệu học','학습 데이터 동기화 권한'),
'accountSyncOriginals':('Original file sync entitlement','Quyền đồng bộ tệp gốc','원본 파일 동기화 권한'),
'accountAllowed':('Allowed','Cho phép','허용'),
'accountNotAllowed':('Not included','Không bao gồm','포함되지 않음'),
'accountNoGifts':('No gifts waiting to be claimed.','Chưa có quà đang chờ nhận.','받을 선물이 없습니다.'),
'accountGiftInfo':('Ultra {days} days · Claim by {date}','Ultra {days} ngày · Nhận trước {date}','Ultra {days}일 · 수령 기한 {date}'),
'accountClaimGift':('Claim gift','Nhận quà','선물 받기'),
'accountGiftConfirm':('Claim “{name}”? The server checks eligibility. A finite Ultra gift queues after your current Ultra. No payment or auto-renewal.','Nhận “{name}”? Server sẽ kiểm tra điều kiện. Quà Ultra hữu hạn nối sau Ultra hiện có. Không thanh toán hoặc tự gia hạn.','“{name}” 선물을 받으시겠습니까? 서버에서 자격을 확인합니다. 현재 Ultra 이후에 기간이 추가됩니다. 결제나 자동 갱신은 없습니다.'),
'accountGiftReceived':('Gift received. Refresh the plan if it has not loaded yet.','Đã nhận quà. Làm mới nếu gói chưa tải lại được.','선물을 받았습니다. 요금제가 갱신되지 않으면 새로고침하세요.'),
'accountGiftQueued':('Gift received and queued after your current Ultra.','Đã nhận quà, nối sau thời hạn Ultra hiện có.','선물을 받았습니다. 현재 Ultra 이후에 적용됩니다.'),
'accountGiftUnavailable':('Gift expired, revoked or unavailable. Refresh the list.','Quà đã hết hạn, bị thu hồi hoặc không khả dụng. Hãy làm mới.','만료, 취소되었거나 사용할 수 없는 선물입니다. 새로고침하세요.'),
'accountGiftCooldown':('A gift was already claimed successfully within the last 90 days.','Đã nhận quà thành công trong 90 ngày gần đây.','최근 90일 이내에 이미 선물을 받았습니다.'),
'accountVerifiedRequired':('A verified account is required.','Cần tài khoản đã xác minh email.','인증된 계정이 필요합니다.'),
'accountGiftUnlimited':('An unlimited Ultra plan is already active.','Tài khoản đã có Ultra không thời hạn.','이미 무기한 Ultra 요금제를 사용 중입니다.')}
p=Path('/home/user/Workspace/Keepit-OCR/js/core/languages.js');s=p.read_text()
for i,lang in enumerate(['en','vi','ko']):
 marker=f'    {lang}: {{';assert marker in s;s=s.replace(marker,marker+'\n      '+',\n      '.join(k+':'+json.dumps(v[i],ensure_ascii=False)for k,v in entries.items())+',',1)
p.write_text(s)
