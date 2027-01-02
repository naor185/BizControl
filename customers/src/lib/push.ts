import { PushNotifications } from "@capacitor/push-notifications";
import { isNativeApp } from "@/lib/platform";
import { API, apiFetch, getToken } from "@/lib/api";

let registeredFor: string | null = null;
let listenersInstalled = false;
const DEVICE_KEY = "bizfind_device_token";
function debugLog(message: string) {
    if (!getToken()) return;
    apiFetch("/api/marketplace/auth/push/client-log", { method: "POST", body: JSON.stringify({ message }) }).catch(() => {});
}

export function registerForPushNotifications() {
    const auth = getToken();
    if (!isNativeApp() || !auth || registeredFor === auth) return;
    registeredFor = auth;
    if (!listenersInstalled) {
        listenersInstalled = true;
        PushNotifications.addListener("registration", token => {
            if (!getToken()) return;
            localStorage.setItem(DEVICE_KEY, token.value);
            const platform = /android/i.test(navigator.userAgent) ? "android" : "ios";
            apiFetch("/api/marketplace/auth/push/register-token", {method:"POST",body:JSON.stringify({token:token.value,platform})})
                .then(()=>debugLog("register-token POST succeeded"))
                .catch(()=>{registeredFor=null;debugLog("register-token POST failed")});
        });
        PushNotifications.addListener("registrationError",()=>{registeredFor=null;debugLog("push registration failed")});
        PushNotifications.addListener("pushNotificationActionPerformed",action=>{
            const path=action.notification?.data?.deep_link;
            if (typeof path==="string" && path.startsWith("/me") && !path.startsWith("//")) window.location.href=path;
        });
    }
    (async()=>{
        try{
            let permission=await PushNotifications.checkPermissions();
            if(permission.receive==="prompt")permission=await PushNotifications.requestPermissions();
            if(permission.receive!=="granted"){registeredFor=null;return;}
            if(getToken()!==auth){registeredFor=null;return;}
            await PushNotifications.register();
        }catch{registeredFor=null;debugLog("push permission/register failed")}
    })();
}

export function detachPushForLogout(auth:string|null) {
    registeredFor=null;
    if(!isNativeApp()||!auth)return;
    const token=localStorage.getItem(DEVICE_KEY);
    if(!token)return;
    // The backend filters by both old customer ID and device token; a concurrent new login remains bound to the new account.
    fetch(`${API}/api/marketplace/auth/push/register-token?token=${encodeURIComponent(token)}`,{
        method:"DELETE",headers:{Authorization:`Bearer ${auth}`},keepalive:true
    }).catch(()=>{});
}
