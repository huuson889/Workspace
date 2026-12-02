// Public deployment settings for the existing Keepit project, not credentials.
// Never put a service-role key, password or Google client secret in this file.
export const DEPLOYMENT = Object.freeze({
  "url": "https://drpfvxmcxgwlfpotnebh.supabase.co",
  "key": "sb_publishable_76Ao67snoLxIvvarO5PNqA_2nK3QRbV",
  "confirmed": true
});
// Support mailbox explicitly chosen by the user; Gmail access remains separate.
export const SUPPORT_EMAIL = 'huuson889@gmail.com';
export function gmailInboxURL(email=SUPPORT_EMAIL){
 const url=new URL('https://mail.google.com/mail/');
 if(email){if(typeof email!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('support_email');url.searchParams.set('authuser',email);}
 return url.href;
}
