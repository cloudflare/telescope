export type AuthMode='signup'|'login'|'logout'|'forgot-password'|'reset-password'|'verify'|'accept-invite';
export type AuthOperation='signup'|'login'|'demo-login'|'logout'|'forgot-password'|'reset-password'|'verify-email'|'invite'|'accept-invite';
export type AuthConfig={passwordLoginEnabled:boolean;signupUrl:string;alternativeLoginUrl:string;demoLoginEnabled?:boolean;turnstileSiteKey?:string;signupTurnstileSiteKey?:string};
export type Invitation={email:string;username:string;tenant_name:string;expired:boolean;kind?:'organization';existing_account?:boolean};
export function safeAuthRedirect(value:string|null|undefined):string {
  if(!value||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u0020\u007f]/.test(value))return '/';
  try{const url=new URL(value,'https://local.invalid');return url.origin==='https://local.invalid'?`${url.pathname}${url.search}${url.hash}`:'/'}catch{return '/'}
}
export function passwordConfirmationError(password:string,confirmation:string):string {
  if(password.length<8)return 'Use at least eight characters.';
  return password===confirmation?'':'Passwords do not match.';
}
export const passwordLoginOnHost=(hostname:string)=>!hostname.toLowerCase().includes('-demo.');
export async function authRequest<T=Record<string,unknown>>(operation:AuthOperation,body:Record<string,string>={},signal?:AbortSignal):Promise<T>{
  const response=await fetch(`/auth-api/${operation}`,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal});
  const data=await response.json();
  if(!response.ok){const known:Record<string,string>={invalid_credentials:'Invalid username or password.',invalid_token:'This link is invalid or has expired.',token_expired:'This link has expired. Request a new link.',invite_expired:'This invitation has expired. Ask your organization administrator for a new link.',invite_pending:'Accept your invitation before signing in.',password_too_short:'Use at least eight characters.',demo_unavailable:'The shared demo is temporarily unavailable. Please try again shortly.',admin_only:'This demo supports the Platform admin role. Choose Try demo to continue.',turnstile_required:'Complete the security check before trying the demo.',verify_failed:'The security check could not be verified. Complete a new check and try again.','timeout-or-duplicate':'The security check expired or was already used. Complete a new check and try again.','invalid-input-response':'The security check was not accepted. Complete a new check and try again.','invalid-input-secret':'The shared demo security check is temporarily unavailable. Please try again shortly.'};throw new Error(data.message||known[data.error]||(response.status===429?'Too many attempts. Please wait before trying again.':'Could not complete this request. Please try again.'))}
  return data;
}
