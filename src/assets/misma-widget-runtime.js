(function () {
"use strict";
var tag=document.currentScript,key=tag&&tag.dataset.siteKey,api=tag&&tag.dataset.endpoint;
if(!key||!api){console.warn("[Misma] Missing site key or API endpoint.");return;}

// Ask the browser to populate its speech voice list while the widget is being initialized.
// The first spoken reply should not be the first time the browser is asked for voices.
function primeWidgetSpeechVoices(){
  var synth=window.speechSynthesis;
  if(!synth||typeof synth.getVoices!=="function")return;
  function refresh(){try{synth.getVoices();}catch(error){}}
  refresh();
  if(typeof synth.addEventListener==="function")synth.addEventListener("voiceschanged",refresh);
}
primeWidgetSpeechVoices();

function initWidget(initialConfig){
var siteSessionKey=key+"_"+location.hostname.toLowerCase();
var store="misma_visitor_"+siteSessionKey,conversationStore="misma_conversation_"+siteSessionKey;
var visitor="",conversation=null,pendingClose=null;
try{visitor=sessionStorage.getItem(store)||crypto.randomUUID();sessionStorage.setItem(store,visitor);conversation=sessionStorage.getItem(conversationStore)||null;}
catch(error){visitor="v-"+Date.now()+"-"+Math.random().toString(36).slice(2);}
var host=document.createElement("div");host.setAttribute("data-misma-widget-root","true");
host.style.cssText="position:fixed;left:20px;bottom:20px;z-index:2147483647";
var mobileWidgetViewport=window.matchMedia("(max-width:520px)");
function positionWidgetHost(){
  host.style.bottom=mobileWidgetViewport.matches
    ? "calc(60px + env(safe-area-inset-bottom, 0px))"
    : "20px";
}
positionWidgetHost();
if(typeof mobileWidgetViewport.addEventListener==="function")mobileWidgetViewport.addEventListener("change",positionWidgetHost);
document.body.appendChild(host);
var root=host.attachShadow?host.attachShadow({mode:"open"}):host;
root.innerHTML=[
"<style>",
":host{--misma-header-bg:#111827;--misma-header-text:#fff;--misma-header-subtitle:#b6c1cf;--misma-chat-bg:#f8fafc;--misma-text:#182232;--misma-bot-bg:#fff;--misma-bot-text:#1a2635;--misma-user-bg:#172033;--misma-user-text:#fff;--misma-send-bg:#22c55e;--misma-header-button-bg:#ffffff1c;--misma-footer-bg:#fff;--misma-font:Inter,system-ui,sans-serif;font-family:var(--misma-font);color:var(--misma-text)}",
".launch{min-height:58px;padding:0 18px 0 12px;display:inline-flex;align-items:center;justify-content:center;gap:10px;border:1px solid #ffffff25;border-radius:999px;background:#080b10;color:#fff;box-shadow:0 8px 28px #0003;cursor:pointer;font:600 14px var(--misma-font)}",
".launch-logo{display:block;width:30px;height:30px;flex:none}.launch-label{white-space:nowrap;font-size:14px;line-height:1}",
".panel{display:none;position:absolute;left:0;bottom:70px;width:min(380px,calc(100vw - 32px));height:min(570px,calc(100dvh - 110px));min-width:270px;min-height:350px;max-width:calc(100vw - 28px);max-height:calc(100dvh - 96px);box-sizing:border-box;background:#fff;border:1px solid #dce3ec;border-radius:19px;overflow:hidden;box-shadow:0 18px 55px #0f172a40;grid-template-rows:auto minmax(0,1fr) auto auto auto}",
".panel.open{display:grid}",
".top{display:flex;align-items:center;gap:7px;padding:12px;background:var(--misma-header-bg);color:var(--misma-header-text);min-width:0}.brand{flex:1;min-width:0;overflow:hidden}.brand b,.brand small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.brand b{font-size:14px}.brand small{font-size:11px;color:var(--misma-header-subtitle)}.top button{width:34px;height:34px;flex:none;border:0;border-radius:9px;background:var(--misma-header-button-bg);color:var(--misma-header-text);cursor:pointer;font:600 19px/1 system-ui}",
".top .social-link{box-sizing:border-box;width:34px;height:34px;display:grid;place-items:center;flex:none;border:0;border-radius:9px;background:var(--misma-header-button-bg);color:var(--misma-header-text);text-decoration:none}.top .social-link[hidden]:not(.is-visible){display:none!important}.top .social-link.is-visible{display:grid!important}.top .social-link svg{width:18px;height:18px;display:block;fill:currentColor;stroke:none}.top .social-link:hover,.top button:hover{background:#ffffff30}",
".top .social-link.whatsapp-link{background:#25D366;color:#fff}.top .social-link.whatsapp-link:hover{background:#1fba59}.top .social-link.instagram-link{background:linear-gradient(45deg,#feda75 0%,#fa7e1e 25%,#d62976 55%,#962fbf 78%,#4f5bd5 100%);color:#fff}.top .social-link.instagram-link:hover{filter:brightness(1.08)}.top .social-link.gmail-link{background:transparent;color:#ea4335}.top .social-link.gmail-link svg{width:26px;height:26px}.top .social-link.gmail-link:hover{background:#ffffff30}",
".messages{min-height:0;overflow:auto;padding:13px;background:var(--misma-chat-bg);display:flex;flex-direction:column;gap:9px;overscroll-behavior:contain}.bubble{max-width:88%;padding:10px 12px;border-radius:13px;font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}.ai{align-self:flex-start;background:var(--misma-bot-bg);border:1px solid #e6ebf2;color:var(--misma-bot-text)}.user{align-self:flex-end;background:var(--misma-user-bg);color:var(--misma-user-text)}.err{align-self:flex-start;background:#fff0ef;color:#9c332c}.typing{color:#697789;display:flex;align-items:center;gap:5px;font-style:italic}.typing:after{content:'';width:5px;height:5px;border-radius:50%;background:#22c55e;animation:misma-dot .9s ease-in-out infinite alternate}@keyframes misma-dot{to{opacity:.2;transform:translateY(-3px)}}",
".misma-recommendations{align-self:flex-start;width:100%;min-width:0;display:block;padding:2px 0 5px;box-sizing:border-box}.misma-recommendations-title{display:block;margin:0 0 7px;font-size:11px;font-weight:700;color:#64748b;letter-spacing:.04em;text-transform:uppercase}.misma-recommendations-track{display:flex;flex-flow:row nowrap;align-items:stretch;gap:8px;width:100%;max-width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;padding:1px 1px 8px;box-sizing:border-box;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;touch-action:pan-x}.misma-recommendations-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;width:100%;min-width:0}.misma-recommendation-card{display:flex;flex-direction:column;gap:5px;min-width:0;padding:6px;border:1px solid #e1e7ef;border-radius:11px;background:#fff;box-shadow:0 1px 2px #0f172a08}.misma-recommendations-track .misma-recommendation-card{flex:0 0 166px;width:166px;max-width:72%;scroll-snap-align:start}.misma-recommendation-card img{display:block;width:100%;height:104px;flex:none;object-fit:cover;border-radius:7px;background:#f1f5f9}.misma-recommendation-copy{min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px}.misma-recommendation-copy strong{width:100%;font-size:11px;line-height:1.3;color:#172033;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.misma-recommendation-detail{font-size:10px;line-height:1.3;color:#64748b;overflow-wrap:anywhere}.misma-recommendation-price{font-size:11px;font-weight:700;color:#172033;line-height:1.25}.misma-recommendation-note{font-size:10px;line-height:1.3;color:#9a3412;font-weight:650}.misma-recommendation-copy a{font-size:10px;font-weight:650;color:#15803d;text-decoration:none;margin-top:1px}.misma-recommendation-copy a:hover{text-decoration:underline}",
".composer-wrap{padding:10px 10px 8px;border-top:1px solid #e8edf3;background:var(--misma-footer-bg)}.composer{display:flex;align-items:flex-end;gap:8px;margin:0;padding:7px 7px 7px 10px;min-width:0;border:1px solid color-mix(in srgb,var(--misma-footer-bg) 78%,#64748b 22%);border-radius:15px;background:color-mix(in srgb,var(--misma-footer-bg) 90%,#64748b 10%);box-shadow:0 1px 2px #0f172a0c}.composer textarea{box-sizing:border-box;flex:1;min-width:0;min-height:36px;max-height:108px;resize:none;border:0;outline:0;padding:8px 3px;background:transparent;font:400 13px/1.45 var(--misma-font);color:var(--misma-text)}.composer-actions{display:flex;align-items:center;gap:5px;flex:none;padding-bottom:2px}.icon-btn{width:35px;height:35px;display:grid;place-items:center;border:0;border-radius:50%;background:transparent;color:#536274;cursor:pointer;padding:0}.icon-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.icon-btn.is-active{background:#e8f8ee;color:#16a34a}.send-btn{width:38px;height:38px;display:grid;place-items:center;border:0;border-radius:50%;background:var(--misma-send-bg);color:#fff;cursor:pointer;padding:0}.send-btn svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.send-btn[disabled]{opacity:.5;cursor:not-allowed}",
".handoff{display:none;padding:12px;border-top:1px solid #e8edf3;background:var(--misma-footer-bg);gap:8px}.handoff.open{display:grid}.handoff b{font-size:13px}.handoff p{margin:0;font-size:11px;color:#657286;line-height:1.45}.handoff input,.handoff textarea{box-sizing:border-box;width:100%;min-width:0;border:1px solid #dce2eb;border-radius:10px;padding:10px;font-family:inherit;font-size:13px;line-height:1.4;color:#182232}.handoff button{border:0;border-radius:10px;background:#172033;color:#fff;padding:10px 13px;cursor:pointer}.status{padding:0 12px 7px;font-size:11px;color:#718096;background:var(--misma-footer-bg);min-height:0}.composer.recording textarea{display:none}.recording-waveform{display:none;flex:1;align-items:center;justify-content:center;min-width:0;height:42px;gap:3px;overflow:hidden}.composer.recording .recording-waveform{display:flex}.recording-waveform i{display:block;width:3px;height:8px;flex:none;border-radius:9px;background:#22c55e;animation:misma-recording-wave .72s ease-in-out infinite alternate}.recording-waveform i:nth-child(3n){animation-delay:-.38s}.recording-waveform i:nth-child(3n + 1){animation-delay:-.16s}.recording-waveform i:nth-child(4n){animation-duration:.92s}@keyframes misma-recording-wave{from{height:5px;opacity:.55}to{height:29px;opacity:1}}.mic.is-active{color:#16a34a;background:#e8f8ee;animation:misma-mic-pulse 1.3s ease-in-out infinite}@keyframes misma-mic-pulse{50%{box-shadow:0 0 0 5px #22c55e20}}.voice-view{display:none;position:absolute;inset:0;z-index:8;box-sizing:border-box;flex-direction:column;align-items:center;justify-content:space-between;gap:10px;padding:12px;color:#f4f6fb;background:#0b0d12;border-radius:18px;overflow:hidden;font-family:var(--misma-font)}.voice-view.open{display:flex}.voice-top{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:34px;gap:8px;color:#f4f6fb;font-size:13px;font-weight:600}.voice-exit{width:34px;height:34px;display:grid;place-items:center;border:1px solid #ffffff2a;border-radius:50%;background:#ffffff0d;color:#fff;cursor:pointer;font-size:19px}.voice-content{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;width:100%;min-height:0;gap:12px}.voice-mode-choice{display:inline-flex;align-items:center;gap:3px;padding:3px;border:1px solid #ffffff20;border-radius:999px;background:#ffffff0d}.voice-mode-choice button{min-height:36px;padding:8px 12px;border:0;border-radius:999px;background:transparent;color:#c5ceda;font:500 12px var(--misma-font);cursor:pointer}.voice-mode-choice button.is-selected{background:#e8eef8;color:#0d1420;font-weight:700}.voice-orb{display:grid;place-items:center;width:clamp(112px,30vw,154px);height:clamp(112px,30vw,154px);flex:none;padding:0;border:0;border-radius:50%;background:radial-gradient(circle at 35% 30%,#e1edff,#8ab4ff 46%,#3b5bdb 100%);box-shadow:0 0 55px #6c97ff47,inset 0 0 25px #ffffff4d;cursor:pointer;transition:opacity .2s,filter .2s,transform .2s}.voice-orb span{width:30%;height:30%;border-radius:50%;background:#ffffff61;filter:blur(9px)}.voice-orb[data-state=starting],.voice-orb[data-state=thinking]{animation:misma-voice-think 1s ease-in-out infinite}.voice-orb[data-state=listening]{animation:misma-voice-breathe 1.6s ease-in-out infinite}.voice-orb[data-state=speaking]{animation:misma-voice-speak .7s ease-in-out infinite}.voice-orb[data-state=ready]{opacity:.78}.voice-orb[data-state=muted]{opacity:.3;filter:grayscale(1)}.voice-status{min-height:1.4em;margin:0;color:#cbd5e1;font-size:13px;text-align:center}.voice-controls{display:flex;justify-content:center;flex-wrap:wrap;gap:7px;width:100%}.voice-control{min-width:78px;min-height:38px;padding:8px 13px;border:1px solid #ffffff40;border-radius:999px;background:transparent;color:#f4f6fb;font:500 12px var(--misma-font);cursor:pointer}.voice-control[aria-pressed=true]{background:#ffffff20}.voice-control.is-stop{background:#303d50;border-color:#303d50}.voice-control.is-end{background:#d94c56;border-color:#d94c56}.voice-control[hidden]{display:none!important}.mic-permission-backdrop{display:none;position:fixed;inset:0;z-index:2147483647;align-items:center;justify-content:center;padding:10px;background:rgba(0,0,0,.55);font-family:Roboto,\"Google Sans\",system-ui,sans-serif;animation:misma-mic-fade-in .15s ease both}.mic-permission-backdrop.open{display:flex}.mic-permission-dialog{box-sizing:border-box;width:min(440px,calc(100vw - 20px));min-height:270px;padding:24px;border:0;border-radius:24px;background:#2b2d30;color:#e3e3e3;box-shadow:0 18px 56px #0007;text-align:left;animation:misma-mic-scale-in .15s ease both;outline:none}.mic-permission-head{display:flex;align-items:center;gap:12px;min-height:40px}.mic-permission-icon{display:grid;place-items:center;flex:0 0 40px;width:40px;height:40px;border-radius:50%;background:#22c55e;color:#fff}.mic-permission-icon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}.mic-permission-title{margin:0;color:#e3e3e3;font-size:16px;font-weight:400;line-height:1.2}.mic-permission-title strong{font-weight:700;white-space:nowrap}.mic-permission-actions{display:grid;gap:4px;margin-top:20px}.mic-permission-actions button{box-sizing:border-box;display:block;width:100%;min-height:52px;padding:10px 14px;border:0;border-radius:10px;background:#22c55e;color:#ecfdf5;font:500 16px/1.2 Roboto,\"Google Sans\",system-ui,sans-serif;text-align:center;cursor:pointer;touch-action:manipulation;transition:background .15s ease,transform .15s ease,opacity .15s ease}.mic-permission-actions button:hover:not(:disabled){background:#4ade80}.mic-permission-actions button:active:not(:disabled){background:#16a34a;transform:scale(.99)}.mic-permission-actions button:disabled{opacity:.62;cursor:wait}.mic-permission-help{display:none;margin-top:20px}.mic-permission-help.open{display:block}.mic-permission-help p{margin:0;color:#e3e3e3;font-size:14px;line-height:1.5}.mic-permission-help .mic-permission-steps{margin-top:10px;color:#b8bdc4;font-size:13px}.mic-permission-help .mic-permission-actions{margin-top:20px}.mic-permission-got-it{display:none}.mic-permission-got-it.open{display:block}.mic-permission-status{display:none;margin-top:10px;color:#cbd5e1;font-size:12px;text-align:center}.mic-permission-backdrop[data-requesting=true] .mic-permission-status{display:block}.mic.is-never-allowed{position:relative;opacity:.48}.mic.is-never-allowed:after{content:'';position:absolute;width:26px;height:2px;border-radius:2px;background:currentColor;transform:rotate(-48deg);box-shadow:0 0 0 1px #fff}.mic-permission-actions button:focus-visible{outline:2px solid #ecfdf5;outline-offset:2px}@keyframes misma-mic-fade-in{from{opacity:0}to{opacity:1}}@keyframes misma-mic-scale-in{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:scale(1)}}@media(prefers-reduced-motion:reduce){.mic-permission-backdrop,.mic-permission-dialog,.mic-permission-actions button{animation:none!important;transition:none!important}}@keyframes misma-voice-breathe{0%,100%{transform:scale(.96)}50%{transform:scale(1.06)}}@keyframes misma-voice-think{0%,100%{opacity:.55;transform:scale(.94)}50%{opacity:.95;transform:scale(1)}}@keyframes misma-voice-speak{0%,100%{transform:scale(.98)}50%{transform:scale(1.12)}}",
"@media(max-width:520px){.launch{width:54px;height:54px;min-height:54px;padding:0;gap:0;border-radius:50%}.launch-label{display:none}.panel{left:0;right:auto;width:calc(100vw - 28px);max-width:calc(100vw - 28px);height:min(570px,calc(100dvh - 100px))}}",
"@media(prefers-reduced-motion:reduce){.launch,.typing:after{animation:none;transition:none}}",
"</style>",
"<button class='launch' aria-label='Open Misma chat' aria-expanded='false'><svg class='launch-logo' viewBox='0 0 100 100' fill='none' aria-hidden='true'><circle cx='50' cy='50' r='50' fill='#080b10'/><polyline points='17,48 32,63 56,36' stroke='#fff' stroke-width='10' stroke-linecap='round' stroke-linejoin='round'/><polyline points='37,48 52,63 76,36' stroke='#fff' stroke-width='10' stroke-linecap='round' stroke-linejoin='round'/></svg><span class='launch-label'>Ask Misma</span></button>",
"<section class='panel' aria-label='Misma customer chat'><header class='top'><div class='brand'><b>Misma</b><small>Business assistant</small></div>",
"<a class='social-link whatsapp-link' href='#' target='_blank' rel='noopener noreferrer' aria-label='Chat with this business on WhatsApp' title='Chat on WhatsApp' hidden><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M20.52 3.48A11.86 11.86 0 0 0 12.08 0C5.5 0 .15 5.35.15 11.93c0 2.1.55 4.15 1.6 5.96L.05 24l6.27-1.64a11.9 11.9 0 0 0 5.75 1.47h.01c6.58 0 11.93-5.35 11.93-11.93a11.86 11.86 0 0 0-3.49-8.42ZM12.08 21.8a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.72.98.99-3.63-.24-.37a9.88 9.88 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.9-9.9a9.83 9.83 0 0 1 7.01 2.91 9.84 9.84 0 0 1 2.9 7.01c0 5.46-4.44 9.9-9.9 9.9Zm5.43-7.41c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.47-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.09 4.49.71.31 1.27.5 1.7.64.71.23 1.36.2 1.87.12.57-.08 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z'/></svg></a>",
"<a class='social-link instagram-link' href='#' target='_blank' rel='noopener noreferrer' aria-label='View this business on Instagram' title='Instagram' hidden><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4h-9Zm4.5 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm5.25-3.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z'/></svg></a>",
"<a class='social-link gmail-link' href='#' target='_blank' rel='noopener noreferrer' aria-label='Email this business with Gmail' title='Gmail' hidden><svg viewBox='0 0 48 48' aria-hidden='true' focusable='false'><circle cx='24' cy='24' r='23' fill='#fff'/><path d='M12 35V16' fill='none' stroke='url(#mismaGmailLeft)' stroke-width='7' stroke-linecap='round'/><path d='M12 16 24 26' fill='none' stroke='#EA4335' stroke-width='7' stroke-linecap='round' stroke-linejoin='round'/><path d='M24 26 36 16' fill='none' stroke='url(#mismaGmailTop)' stroke-width='7' stroke-linecap='round' stroke-linejoin='round'/><path d='M36 16V35' fill='none' stroke='url(#mismaGmailRight)' stroke-width='7' stroke-linecap='round'/><defs><linearGradient id='mismaGmailLeft' x1='12' y1='15' x2='12' y2='35' gradientUnits='userSpaceOnUse'><stop stop-color='#EA719B'/><stop offset='.45' stop-color='#EA4335'/></linearGradient><linearGradient id='mismaGmailTop' x1='24' y1='26' x2='36' y2='16' gradientUnits='userSpaceOnUse'><stop stop-color='#EA4335'/><stop offset='.65' stop-color='#FBBC04'/></linearGradient><linearGradient id='mismaGmailRight' x1='36' y1='16' x2='36' y2='35' gradientUnits='userSpaceOnUse'><stop stop-color='#34A853'/><stop offset='1' stop-color='#4285F4'/></linearGradient></defs></svg></a>",
"<button class='human' type='button' title='Request a human' aria-label='Request a human'><svg viewBox='0 0 24 24' width='18' height='18' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'><circle cx='12' cy='8' r='3.4'/><path d='M5 20a7 7 0 0 1 14 0M19 5v4m-2-2h4'/></svg></button>",
"<button class='close' type='button' aria-label='Close' title='Close'>×</button></header>",
"<div class='messages' aria-live='polite'><div class='bubble ai' data-welcome-message='true'>Hello! I am Misma. How can I help you today?</div></div>",
"<div class='handoff'><b>Speak with a person</b><p>Leave your details and an assistant will follow up in this conversation.</p><input name='name' maxlength='120' placeholder='Your name' autocomplete='name'><input name='email' maxlength='240' type='email' placeholder='Email (optional)'><input name='phone' maxlength='80' placeholder='Phone (optional)'><textarea name='reason' maxlength='500' placeholder='What would you like help with?'></textarea><button class='handoff-submit' type='button'>Request a human</button></div>",
"<div class='composer-wrap'><form class='composer'><div class='recording-waveform' aria-label='Listening'><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><textarea name='message' maxlength='2000' placeholder='Message Misma…' aria-label='Message Misma' rows='1'></textarea><div class='composer-actions'>",
"<button class='icon-btn mic' type='button' aria-label='Start microphone dictation' title='Dictate message'><svg viewBox='0 0 24 24'><rect x='9' y='2.5' width='6' height='12' rx='3'/><path d='M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M9 21.5h6'/></svg></button>",
"<button class='send-btn primary is-voice' type='button' aria-label='Start voice chat' title='Start voice chat'><svg viewBox='0 0 24 24'><rect x='3' y='9' width='3' height='6' rx='1.5'/><rect x='8' y='5' width='3' height='14' rx='1.5'/><rect x='13' y='7' width='3' height='10' rx='1.5'/><rect x='18' y='3' width='3' height='18' rx='1.5'/></svg></button>",
"</div></form></div>",
"<div class='status' role='status' aria-live='polite'></div><div class='voice-view' role='dialog' aria-modal='true' aria-label='Misma speech talk'><div class='voice-top'><span>Misma speech talk</span><button class='voice-exit' type='button' aria-label='Exit speech talk' title='Exit'>×</button></div><div class='voice-content'><div class='voice-mode-choice' role='group' aria-label='Voice conversation style'><button type='button' class='voice-mode is-selected' data-mode='hands-free' aria-pressed='true'>Hands-free</button><button type='button' class='voice-mode' data-mode='push-to-talk' aria-pressed='false'>Push to talk</button></div><button class='voice-orb' type='button' data-state='starting' aria-label='Voice conversation is connecting'><span aria-hidden='true'></span></button><p class='voice-status' aria-live='polite'>Connecting to your microphone…</p></div><div class='voice-controls'><button type='button' class='voice-control voice-mute' aria-pressed='false'>Mute</button><button type='button' class='voice-control voice-stop is-stop' hidden>Stop</button><button type='button' class='voice-control voice-end is-end'>End</button></div></div></section>"

,"<div class='mic-permission-backdrop' role='presentation' aria-hidden='true'><section class='mic-permission-dialog' role='alertdialog' aria-modal='true' aria-labelledby='mic-permission-title' tabindex='-1'><div class='mic-permission-head'><span class='mic-permission-icon' aria-hidden='true'><svg viewBox='0 0 24 24'><rect x='9' y='2.5' width='6' height='12' rx='3'/><path d='M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M9 21.5h6'/></svg></span><p class='mic-permission-title' id='mic-permission-title'><strong>misma.onrender.com</strong> wants to use your microphone</p></div><div class='mic-permission-help'><p class='mic-permission-copy'></p><p class='mic-permission-steps'></p><div class='mic-permission-actions'><button type='button' class='mic-permission-got-it'>Got it</button></div></div><div class='mic-permission-actions mic-permission-choices'><button type='button' class='mic-permission-while'>Allow while visiting the site</button><button type='button' class='mic-permission-once'>Allow this time</button><button type='button' class='mic-permission-never'>Never allow</button></div><span class='mic-permission-status' role='status'>Requesting microphone access…</span></section></div>"
].join("");

var $=function(selector){return root.querySelector(selector);};
var panel=$(".panel"),messages=$(".messages"),input=$(".composer textarea"),status=$(".status"),handoff=$(".handoff"),composer=$(".composer");
var micButton=$(".mic"),primaryButton=$(".primary"),whatsappLink=$(".whatsapp-link"),instagramLink=$(".instagram-link"),gmailLink=$(".gmail-link");
var MISMA_ORIGIN_LABEL="misma.onrender.com";
var micPermissionDialog=$(".mic-permission-backdrop"),micPermissionCard=$(".mic-permission-dialog"),micPermissionChoices=$(".mic-permission-choices"),micPermissionHelp=$(".mic-permission-help"),micPermissionCopy=$(".mic-permission-copy"),micPermissionSteps=$(".mic-permission-steps"),micPermissionWhile=$(".mic-permission-while"),micPermissionOnce=$(".mic-permission-once"),micPermissionNever=$(".mic-permission-never"),micPermissionGotIt=$(".mic-permission-got-it");
var micPreferenceKey="misma_mic_never_allow_"+siteSessionKey,micNeverAllowed=false,micPermissionState="checking",micPermissionStatus=null,pendingMicAction=null,previousMicFocus=null,micRequesting=false;
var micPermissionDomain=micPermissionDialog.querySelector(".mic-permission-title strong");if(micPermissionDomain)micPermissionDomain.textContent=MISMA_ORIGIN_LABEL;
try{micNeverAllowed=localStorage.getItem(micPreferenceKey)==="1";}catch(error){}
function updateMicPreferenceIcon(){micButton.classList.toggle("is-never-allowed",micNeverAllowed);}
updateMicPreferenceIcon();

function applySocialLink(link, rawUrl, expectedHost) {
  if (!link) return;
  link.hidden = true;
  link.setAttribute("hidden", "");
  link.classList.remove("is-visible");
  link.style.display = "none";
  link.removeAttribute("href");
  if (typeof rawUrl !== "string" || !rawUrl) return;
  try {
    var parsed = new URL(rawUrl);
    var hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (parsed.protocol !== "https:" || hostname !== expectedHost) return;
    link.href = parsed.href;
    link.hidden = false;
    link.removeAttribute("hidden");
    link.classList.add("is-visible");
    link.style.display = "grid";
  } catch (error) {
    console.warn("[Misma] Ignoring an invalid website social link.");
  }
}
function applyWidgetTheme(theme) {
  if (!theme || typeof theme !== "object") return;
  var colors = {
    headerBackground:"--misma-header-bg",headerText:"--misma-header-text",headerSubtitleText:"--misma-header-subtitle",chatBackground:"--misma-chat-bg",
    textColor:"--misma-text",botBubbleBackground:"--misma-bot-bg",botBubbleText:"--misma-bot-text",
    userBubbleBackground:"--misma-user-bg",userBubbleText:"--misma-user-text",
    sendButtonBackground:"--misma-send-bg",headerButtonBackground:"--misma-header-button-bg",
    footerBackground:"--misma-footer-bg"
  };
  Object.keys(colors).forEach(function(key){
    var value=key==="footerBackground"&&theme.matchChatBackground===true?theme.chatBackground:theme[key];
    if(typeof value==="string" && /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/.test(value)) host.style.setProperty(colors[key],value);
  });
  var fontStacks={
    "system-ui":"system-ui,-apple-system,BlinkMacSystemFont,sans-serif",
    "Inter":"Inter,system-ui,sans-serif","Roboto":"Roboto,Arial,sans-serif",
    "Poppins":"Poppins,system-ui,sans-serif","Open Sans":"'Open Sans',Arial,sans-serif",
    "Lato":"Lato,Arial,sans-serif","Montserrat":"Montserrat,Arial,sans-serif",
    "Nunito":"Nunito,system-ui,sans-serif","serif":"Georgia,serif","monospace":"ui-monospace,SFMono-Regular,monospace"
  };
  if(Object.prototype.hasOwnProperty.call(fontStacks,theme.fontFamily)){
    host.style.setProperty("--misma-font",fontStacks[theme.fontFamily]);
    var googleFonts={"Inter":"Inter","Roboto":"Roboto","Poppins":"Poppins","Open Sans":"Open+Sans","Lato":"Lato","Montserrat":"Montserrat","Nunito":"Nunito"};
    var family=googleFonts[theme.fontFamily];
    if(family&&!document.querySelector('link[data-misma-font="'+family+'"]')){
      try{var link=document.createElement("link");link.rel="stylesheet";link.href="https://fonts.googleapis.com/css2?family="+family.replace(/ /g,"%20")+":wght@400;500;600;700&display=swap";link.setAttribute("data-misma-font",family);document.head.appendChild(link);}catch(error){/* System font fallback remains active. */}
    }
  }
}
function applyWebsiteSocialLinks(config) {
  if (!config || typeof config !== "object") return;
  if(typeof config.business_name==="string"&&config.business_name.trim()){
    $(".brand b").textContent=config.business_name.trim().slice(0,120);
  }
  if(typeof config.website_url==="string"&&/^https:\/\//i.test(config.website_url)){
    $(".brand small").textContent=config.website_url.slice(0,180);
    $(".brand").title=config.business_name ? config.business_name+" · "+config.website_url : config.website_url;
  }
  applySocialLink($(".whatsapp-link"), config.whatsapp_url, "wa.me");
  applySocialLink($(".instagram-link"), config.instagram_url, "instagram.com");
  applySocialLink($(".gmail-link"), config.gmail_url, "mail.google.com");
  applyWidgetTheme(config.theme);
}

applyWebsiteSocialLinks(initialConfig);
var voiceView=$(".voice-view"),voiceOrb=$(".voice-orb"),voiceStatus=$(".voice-status"),voiceMuteButton=$(".voice-mute"),voiceStopButton=$(".voice-stop"),voiceModeButtons=root.querySelectorAll(".voice-mode");
var busy=false,recognition=null,dictating=false,dictationSendAfterStop=false,voiceSession=false,voiceMuted=false,voiceModeChoice="hands-free",voiceState="idle",voiceRequestController=null,voiceSpeechCancel=null,finalTranscript="",interimTranscript="",typingBubble=null,conversationStatus="",visitorTyping=false,visitorTypingTimer=null,lastTypingSignalAt=0,historyPollTimer=null,widgetDestroyed=false;
function setStatus(message){status.textContent=message||"";}
function isNearMessageBottom(){return messages.scrollHeight-messages.scrollTop-messages.clientHeight<=72;}
function scrollMessagesToBottom(){messages.scrollTop=messages.scrollHeight;}
function createBubbleNode(text,kind,messageId){
  var node=document.createElement("div");node.className="bubble "+kind;node.textContent=text;
  if(messageId!==undefined&&messageId!==null&&String(messageId))node.setAttribute("data-message-id",String(messageId));
  return node;
}
function bubble(text,kind,messageId){
  var follow=isNearMessageBottom(),node=createBubbleNode(text,kind,messageId);
  messages.appendChild(node);if(follow)scrollMessagesToBottom();return node;
}
function showWelcomeMessage(){var node=bubble("Hello! I am Misma. How can I help you today?","ai");node.setAttribute("data-welcome-message","true");return node;}
function renderRecommendations(items){
  if(!Array.isArray(items)||!items.length)return;
  var productMode=items.some(function(item){return item&&(item.type==="product"||item.type==="service");});
  var wrap=document.createElement("div");wrap.className="misma-recommendations";
  var heading=document.createElement("div");heading.className="misma-recommendations-title";
  heading.textContent="Recommended from this website ("+items.length+")";wrap.appendChild(heading);
  var list=document.createElement("div");
  list.className=productMode?"misma-recommendations-track":"misma-recommendations-grid";
  if(productMode){list.setAttribute("role","region");list.setAttribute("aria-label","Product recommendations");list.setAttribute("tabindex","0");}
  items.forEach(function(item){
    if(!item||typeof item.name!=="string"||!item.name.trim())return;
    var imageUrl=typeof item.imageUrl==="string"?item.imageUrl:"",parsedImage;
    try{
      parsedImage=new URL(imageUrl);
      if(parsedImage.protocol!=="https:"||parsedImage.username||parsedImage.password)return;
      if(/(?:^|[\\/_-])(?:logo|banner|favicon|sprite|placeholder|site[-_]?icon|header[-_]?image)(?=$|[\\/_.-])/i.test(decodeURIComponent(parsedImage.pathname)))return;
    }catch(error){return;}
    var card=document.createElement("article");card.className="misma-recommendation-card";
    if(productMode)card.setAttribute("role","listitem");
    var image=document.createElement("img");image.src=parsedImage.href;image.alt=item.name;image.loading="lazy";image.decoding="async";image.referrerPolicy="no-referrer";
    image.addEventListener("error",function(){if(card.parentNode)card.parentNode.removeChild(card);if(!list.children.length&&wrap.parentNode)wrap.parentNode.removeChild(wrap);});
    card.appendChild(image);
    var body=document.createElement("div");body.className="misma-recommendation-copy";
    var name=document.createElement("strong");name.textContent=item.name;body.appendChild(name);
    var addFact=function(label,value){var node=document.createElement("span");node.className="misma-recommendation-detail";node.textContent=label+": "+value;body.appendChild(node);};
    if(typeof item.brand==="string"&&item.brand.trim())addFact("Brand",item.brand);
    if(typeof item.model==="string"&&item.model.trim())addFact("Model",item.model);
    if(typeof item.year==="string"&&item.year.trim())addFact("Year",item.year);
    if(productMode)addFact("Condition",typeof item.condition==="string"&&item.condition.trim()?item.condition:"Not specified");
    else if(typeof item.condition==="string"&&item.condition.trim())addFact("Condition",item.condition);
    if(typeof item.category==="string"&&item.category.trim())addFact("Category",item.category);
    var type=typeof item.type==="string"?item.type:"product";
    var labels={product:"Product",service:"Service",movie:"Movie",video:"Video",music:"Music",post:"Image",article:"Article",event:"Event",book:"Book",recipe:"Recipe",course:"Course"};
    var price=document.createElement("span");price.className="misma-recommendation-price";
    price.textContent=typeof item.price==="string"&&item.price.trim()?item.price:(type==="product"||type==="service"?"Price on request":(labels[type]||"Media"));
    body.appendChild(price);
    if(item.budgetFit==="above"){var note=document.createElement("span");note.className="misma-recommendation-note";note.textContent="Above requested budget";body.appendChild(note);}
    else if(item.matchType==="closest"){var note=document.createElement("span");note.className="misma-recommendation-detail";note.textContent="Closest available match";body.appendChild(note);}
    if(typeof item.url==="string"&&item.url.trim()){
      try{var target=new URL(item.url);if(target.protocol==="https:"&&!target.username&&!target.password){var link=document.createElement("a");link.href=target.href;link.target="_blank";link.rel="noopener noreferrer";link.textContent="View details";body.appendChild(link);}}catch(error){}
    }
    card.appendChild(body);list.appendChild(card);
  });
  if(list.children.length){
    wrap.appendChild(list);
    var follow=isNearMessageBottom();messages.appendChild(wrap);if(follow)scrollMessagesToBottom();
  }
}
function showTyping(){removeTyping();typingBubble=bubble("Misma is thinking","ai typing");}
function removeTyping(){if(typingBubble&&typingBubble.parentNode)typingBubble.parentNode.removeChild(typingBubble);typingBubble=null;}
function setVisitorTyping(next){
  if(visitorTypingTimer&&!next){window.clearTimeout(visitorTypingTimer);visitorTypingTimer=null;}
  if(!conversation||conversationStatus!=="Needs you"||(!next&&!visitorTyping))return;
  visitorTyping=next;
  call({action:"typing",isTyping:next}).catch(function(){});
}
function reportVisitorTyping(){
  if(conversationStatus!=="Needs you"||!conversation||!input.value.trim())return;
  var now=Date.now();
  if(!visitorTyping||now-lastTypingSignalAt>=1200){
    lastTypingSignalAt=now;
    setVisitorTyping(true);
  }
  if(visitorTypingTimer)window.clearTimeout(visitorTypingTimer);
  visitorTypingTimer=window.setTimeout(function(){
    visitorTypingTimer=null;
    setVisitorTyping(false);
  },2800);
}
function resizeInput(){input.style.height="auto";input.style.height=Math.min(108,Math.max(36,input.scrollHeight))+"px";}
function updatePrimary(){
  var hasText=Boolean(input.value.trim());
  var canSend=dictating||hasText;
  primaryButton.classList.toggle("is-voice",!canSend&&!voiceSession);
  if(canSend){primaryButton.setAttribute("aria-label",dictating?"Stop recording and send transcript":"Send message");primaryButton.title=dictating?"Stop recording and send":"Send message";primaryButton.innerHTML="<svg viewBox='0 0 24 24'><path d='M12 19V5m-7 7 7-7 7 7'/></svg>";}
  else if(voiceSession){primaryButton.setAttribute("aria-label","End voice chat");primaryButton.title="End voice chat";primaryButton.innerHTML="<svg viewBox='0 0 24 24'><rect x='6' y='6' width='12' height='12' rx='2'/></svg>";}
  else{primaryButton.setAttribute("aria-label","Start voice chat");primaryButton.title="Start voice chat";primaryButton.innerHTML="<svg viewBox='0 0 24 24'><rect x='3' y='9' width='3' height='6' rx='1.5'/><rect x='8' y='5' width='3' height='14' rx='1.5'/><rect x='13' y='7' width='3' height='10' rx='1.5'/><rect x='18' y='3' width='3' height='18' rx='1.5'/></svg>";}
  primaryButton.disabled=busy&&!voiceSession;
}
function call(payload,signal){
  return fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.assign({siteKey:key,visitorId:visitor,conversationId:conversation,pageUrl:location.href},payload)),signal:signal})
    .then(function(response){return response.json().then(function(data){if(!response.ok||data.error)throw Error(data.error||"Misma could not complete this request.");return data;});})
    .then(function(data){
      if(Object.prototype.hasOwnProperty.call(data,"whatsapp_url")||Object.prototype.hasOwnProperty.call(data,"instagram_url")||Object.prototype.hasOwnProperty.call(data,"gmail_url"))applyWebsiteSocialLinks(data);
      if(data.conversationId){conversation=data.conversationId;try{sessionStorage.setItem(conversationStore,String(conversation));}catch(error){}}
      if(data.visitorId){visitor=data.visitorId;try{sessionStorage.setItem(store,visitor);}catch(error){}}
      return data;
    });
}
function pageContentText(node){
  if(!node)return "";
  return String(node.textContent||"").replace(/\s+/g," ").trim().slice(0,500);
}
function pageContentUrl(value,sameOrigin){
  if(typeof value!=="string"||!value.trim())return "";
  try{
    var parsed=new URL(value.trim(),location.href);
    if(parsed.protocol!=="https:"||parsed.username||parsed.password)return "";
    if(sameOrigin&&parsed.origin!==location.origin)return "";
    if(/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(parsed.hostname))return "";
    return parsed.href.slice(0,1400);
  }catch(error){return "";}
}
function extractWebsiteContentFromDom(){
  var pageUrl=new URL(location.href);pageUrl.hash="";pageUrl.search="";
  var items=[],seen=new Set();
  function add(item){
    if(!item||typeof item.name!=="string"||item.name.trim().length<2)return;
    var imageUrl=pageContentUrl(item.imageUrl||"",false);
    if(!imageUrl)return;
    var name=String(item.name).replace(/\s+/g," ").trim().slice(0,180);
    var type=String(item.type||"product").toLowerCase();
    if(!/^(product|service|movie|video|music|post|article|event|book|recipe|course)$/.test(type))return;
    var itemUrl=pageContentUrl(item.url||pageUrl.href,true)||pageUrl.href;
    var key=[type,name.toLowerCase(),imageUrl,itemUrl].join("|");
    if(seen.has(key))return;
    seen.add(key);
    items.push({
      type:type,name:name,
      description:String(item.description||"").replace(/\s+/g," ").trim().slice(0,350),
      imageUrl:imageUrl,url:itemUrl,
      price:String(item.price||"").replace(/\s+/g," ").trim().slice(0,100)
    });
  }
  var typeMap={
    product:"product",service:"service",movie:"movie",videoobject:"video",
    musicrecording:"music",musicalbum:"music",musicgroup:"music",
    imageobject:"post",creativework:"post",article:"article",blogposting:"article",
    newsarticle:"article",socialmediaposting:"post",event:"event",book:"book",
    recipe:"recipe",course:"course"
  };
  function visitStructured(value){
    if(Array.isArray(value)){value.forEach(visitStructured);return;}
    if(!value||typeof value!=="object")return;
    if(Array.isArray(value["@graph"]))visitStructured(value["@graph"]);
    var types=Array.isArray(value["@type"])?value["@type"]:[value["@type"]];
    var type="";
    types.forEach(function(raw){
      var key=String(raw||"").split("/").pop().toLowerCase();
      if(!type&&typeMap[key])type=typeMap[key];
    });
    if(type){
      var image=value.image||value.thumbnailUrl||value.contentUrl;
      if(Array.isArray(image))image=image[0];
      if(image&&typeof image==="object")image=image.url||image.contentUrl;
      var offers=Array.isArray(value.offers)?value.offers[0]:value.offers||{};
      var specification=offers.priceSpecification||{};
      var numericPrice=offers.price??specification.price??value.price;
      var currency=offers.priceCurrency||specification.priceCurrency||"";
      var price=numericPrice==null?"":(currency?currency+" ":"")+String(numericPrice);
      add({
        type:type,name:value.name||value.headline||value.title,
        description:value.description||value.abstract,
        imageUrl:image,
        url:typeof value.url==="string"?value.url:typeof value["@id"]==="string"?value["@id"]:pageUrl.href,
        price:price
      });
    }
    Object.keys(value).forEach(function(key){
      if(key==="offers"||key==="image"||key==="thumbnailUrl"||key==="contentUrl")return;
      var child=value[key];
      if(child&&typeof child==="object")visitStructured(child);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('script[type="application/ld+json"]'),function(script){
    try{visitStructured(JSON.parse(script.textContent||""));}catch(error){}
  });
  function classifyCard(card,forcedType){
    if(!card||card.closest("[data-misma-widget-root]"))return;
    var classes=typeof card.className==="string"?card.className.toLowerCase():"";
    var type=forcedType||(/movie|film/.test(classes)?"movie":/video/.test(classes)?"video":/gallery|photo|image/.test(classes)?"post":"product");
    var titleNode=card.querySelector('[itemprop="name"],[data-product-name],[data-title],h1,h2,h3,h4,[class*="product-title" i],[class*="card-title" i],[class*="movie-title" i],[class*="title" i]');
    var imageNode=card.querySelector("img");
    var name=pageContentText(titleNode)||String(card.getAttribute("data-product-name")||card.getAttribute("data-title")||"").trim();
    if(!name&&imageNode)name=String(imageNode.alt||imageNode.getAttribute("title")||"").trim();
    if(!name||!imageNode)return;
    var imageUrl=imageNode.currentSrc||imageNode.src||imageNode.getAttribute("data-src")||imageNode.getAttribute("data-lazy-src")||imageNode.getAttribute("data-original")||"";
    var priceNode=card.querySelector('[itemprop="price"],[data-price],[class*="price" i]');
    var price=priceNode?(priceNode.getAttribute("content")||priceNode.getAttribute("data-price")||pageContentText(priceNode)):"";
    var descriptionNode=card.querySelector('[itemprop="description"],[class*="description" i],p');
    var link=card.matches("a[href]")?card:card.querySelector("a[href]");
    add({
      type:type,name:name,description:pageContentText(descriptionNode),
      imageUrl:imageUrl,url:link?link.href:pageUrl.href,price:price
    });
  }
  var cardSelector=[
    '[itemtype*="Product" i]','[itemtype*="Movie" i]','[itemtype*="VideoObject" i]',
    '[class*="product-card" i]','[class*="product-item" i]','[data-product-id]','[data-product-name]',
    '[class*="movie-card" i]','[class*="film-card" i]','[data-movie-id]',
    '[class*="video-card" i]','[class*="gallery-item" i]','[class*="media-card" i]'
  ].join(",");
  Array.prototype.forEach.call(document.querySelectorAll(cardSelector),function(card){classifyCard(card);});
  Array.prototype.forEach.call(document.querySelectorAll("figure"),function(figure){
    var image=figure.querySelector("img");
    var caption=figure.querySelector("figcaption");
    if(!image)return;
    classifyCard(figure,"post");
    if(items.length>=30)return;
    if(caption&&!pageContentText(figure.querySelector("h1,h2,h3,h4")))add({
      type:"post",name:pageContentText(caption)||image.alt,
      description:image.alt,imageUrl:image.currentSrc||image.src,
      url:figure.querySelector("a[href]")?.href||pageUrl.href
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll("img[alt]"),function(image){
    if(items.length>=30)return;
    var alt=String(image.alt||image.getAttribute("title")||"").replace(/\s+/g," ").trim();
    if(alt.length<3||/^(image|photo|picture|logo|icon|avatar|thumbnail|placeholder)$/i.test(alt))return;
    var scope=image.closest('figure,[class*="gallery" i],[class*="portfolio" i],[class*="movie" i],[class*="film" i],[class*="product" i],[class*="media" i]')||image.parentElement;
    if(scope&&scope.closest&&scope.closest("[data-misma-widget-root]"))return;
    if(image.naturalWidth>0&&image.naturalWidth<100)return;
    var parentClass=scope&&typeof scope.className==="string"?scope.className.toLowerCase():"";
    var pageContext=(pageUrl.pathname+" "+document.title).toLowerCase();
    var type=/movie|film/.test(parentClass+" "+pageContext)?"movie":
      /video/.test(parentClass+" "+pageContext)?"video":
      /music|album|artist/.test(parentClass+" "+pageContext)?"music":
      /product/.test(parentClass+" "+pageContext)?"product":"post";
    var heading=scope&&scope.querySelector?scope.querySelector("h1,h2,h3,h4,[class*='title' i],figcaption") : null;
    var name=pageContentText(heading)||alt;
    var anchor=image.closest("a[href]");
    add({type:type,name:name,description:alt,imageUrl:image.currentSrc||image.src||image.getAttribute("data-src"),
      url:anchor?anchor.href:pageUrl.href});
  });
  Array.prototype.forEach.call(document.querySelectorAll("video"),function(video){
    var parent=video.closest('[class*="movie" i],[class*="film" i],[class*="video" i],[class*="media" i]')||video.parentElement;
    var heading=parent&&parent.querySelector("h1,h2,h3,h4,[class*='title' i]");
    var title=(video.getAttribute("aria-label")||video.getAttribute("title")||"").trim()||pageContentText(heading)||document.title;
    var poster=video.getAttribute("poster")||"";
    var anchor=parent&&parent.querySelector("a[href]");
    add({type:/movie|film/i.test(parent&&parent.className||"")?"movie":"video",name:title,imageUrl:poster,url:anchor?anchor.href:pageUrl.href});
  });
  var ogTitle=document.querySelector('meta[property="og:title"],meta[name="twitter:title"]');
  var ogImage=document.querySelector('meta[property="og:image"],meta[name="twitter:image"]');
  var ogType=document.querySelector('meta[property="og:type"]');
  if(ogTitle&&ogImage){
    var socialType=String(ogType&&ogType.content||"").toLowerCase();
    add({type:/video|movie/.test(socialType)?"video":/product/.test(socialType)?"product":"post",
      name:ogTitle.content,imageUrl:ogImage.content,url:pageUrl.href,
      description:(document.querySelector('meta[name="description"]')||{}).content||""});
  }
  return items.slice(0,30);
}
function syncRenderedWebsiteContent(){
  if(widgetDestroyed||document.visibilityState==="hidden")return;
  var items=extractWebsiteContentFromDom();
  if(!items.length)return;
  var pageUrl=new URL(location.href);pageUrl.hash="";pageUrl.search="";
  var payload=JSON.stringify(items);
  var hash=2166136261;
  for(var i=0;i<payload.length;i++){hash^=payload.charCodeAt(i);hash=Math.imul(hash,16777619);}
  var fingerprint=(hash>>>0).toString(36);
  var storageKey="misma_content_sync_v1_"+key+"_"+pageUrl.pathname;
  try{if(localStorage.getItem(storageKey)===fingerprint)return;}catch(error){}
  call({action:"content-sync",pageUrl:pageUrl.href,pageTitle:document.title,items:items}).then(function(result){
    if(result&&result.syncedCount>=0){try{localStorage.setItem(storageKey,fingerprint);}catch(error){}}
  }).catch(function(error){
    console.warn("[Misma] Live website content sync will retry after the page changes:",error&&error.message?error.message:"unknown");
  });
}
function startRenderedWebsiteContentSync(){
  var timer=null,lastRun=0;
  function schedule(delay){
    if(timer)window.clearTimeout(timer);
    timer=window.setTimeout(function(){
      timer=null;
      if(Date.now()-lastRun<1200){schedule(1300);return;}
      lastRun=Date.now();syncRenderedWebsiteContent();
    },delay||1600);
  }
  schedule(1800);
  window.setTimeout(function(){schedule(1000);},6500);
  window.addEventListener("pageshow",function(){schedule(800);});
  window.addEventListener("scroll",function(){schedule(1800);},{passive:true});
  document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")schedule(700);});
  if(typeof MutationObserver==="function"&&document.body){
    var observer=new MutationObserver(function(records){
      var relevant=records.some(function(record){
        var target=record.target&&record.target.nodeType===1?record.target:null;
        if(target&&target.closest&&target.closest("[data-misma-widget-root]"))return false;
        return Array.prototype.some.call(record.addedNodes||[],function(node){
          return !(node.nodeType===1&&node.closest&&node.closest("[data-misma-widget-root]"));
        })||record.type==="attributes";
      });
      if(relevant)schedule(1700);
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["src","srcset","data-src","data-lazy-src","poster"]});
  }
}

function closeWidget(){
  panel.classList.remove("open");
  stopVoiceSession();
  stopDictation();
  $(".launch").setAttribute("aria-expanded","false");
  messages.replaceChildren();
  showWelcomeMessage();
  if(!conversation)return;
  var closingConversation=conversation;
  var closingVisitor=visitor;
  pendingClose=call({action:"close",conversationId:closingConversation,visitorId:closingVisitor}).then(function(data){
    if(data.historyDeleted&&conversation===closingConversation){
      conversation=null;
      try{sessionStorage.removeItem(conversationStore);}catch(error){}
    }
    return data;
  }).catch(function(error){
    console.warn("[Misma widget] Session history cleanup could not be confirmed:",error&&error.message?error.message:"unknown");
    return null;
  }).finally(function(){pendingClose=null;});
}
function refreshHistory(){
  if(!conversation||busy)return Promise.resolve(null);
  var follow=isNearMessageBottom();
  return call({action:"history"}).then(function(data){
    conversationStatus=String(data.conversationStatus||"");
    if(Array.isArray(data.messages)){
      var visibleMessages=data.messages.filter(function(item){return item.is_voice!==true;});
      var existingNodes=Array.prototype.slice.call(messages.querySelectorAll(".bubble[data-message-id]"));
      var existingById=new Map();
      existingNodes.forEach(function(node){existingById.set(node.getAttribute("data-message-id"),node);});
      var activeIds=new Set(),changed=false;
      visibleMessages.forEach(function(item){
        var id=String(item.id||"");if(!id)return;
        activeIds.add(id);
        var text=item.role==="human"?"Assistant: "+String(item.text||""):String(item.text||"");
        var kind=item.role==="customer"?"user":"ai";
        var node=existingById.get(id);
        if(node){
          if(node.textContent!==text||node.className!=="bubble "+kind){node.textContent=text;node.className="bubble "+kind;changed=true;}
        }else{
          node=createBubbleNode(text,kind,id);messages.appendChild(node);changed=true;
        }
      });
      existingNodes.forEach(function(node){
        if(!activeIds.has(node.getAttribute("data-message-id"))){node.remove();changed=true;}
      });
      var welcome=messages.querySelector("[data-welcome-message='true']");
      if(visibleMessages.length&&welcome){welcome.remove();changed=true;}
      if(!visibleMessages.length&&!messages.querySelector(".bubble")){showWelcomeMessage();changed=true;}
      if(changed&&follow)scrollMessagesToBottom();
    }
    if(conversationStatus==="Needs you")setStatus((data.messages||[]).some(function(item){return item.role==="human";})?"You are chatting with an assistant.":"Your request has reached the assistant. A reply will appear here.");
    scheduleHistoryPoll();
    return data;
  });
}
function recognitionConstructor(){return window.SpeechRecognition||window.webkitSpeechRecognition||null;}
function stopRecognition(){if(!recognition)return;var current=recognition;recognition=null;current.onresult=null;current.onerror=null;current.onend=null;try{current.abort();}catch(error){}}
function setVoiceState(nextState,message){
  voiceState=nextState;
  voiceOrb.setAttribute("data-state",nextState);
  var labels={idle:"Voice mode ended",starting:"Connecting to your microphone…",ready:"Tap the orb to speak",listening:"Listening…",thinking:"Thinking…",speaking:"Speaking · tap Stop to interrupt",muted:"Microphone muted"};
  voiceStatus.textContent=message||labels[nextState]||"";
  voiceStopButton.hidden=nextState!=="thinking"&&nextState!=="speaking";
  voiceMuteButton.textContent=voiceMuted?"Unmute":"Mute";
  voiceMuteButton.setAttribute("aria-pressed",String(voiceMuted));
  voiceOrb.setAttribute("aria-label",voiceModeChoice==="push-to-talk"?(nextState==="listening"?"Finish speaking turn":"Start speaking turn"):(nextState==="speaking"||nextState==="thinking"?"Interrupt Misma and listen":"Voice conversation is active"));
}
function updateVoiceModeChoice(){
  voiceModeButtons.forEach(function(button){
    var selected=button.getAttribute("data-mode")===voiceModeChoice;
    button.classList.toggle("is-selected",selected);
    button.setAttribute("aria-pressed",String(selected));
  });
}
function listen(isVoiceChat){
  var Recognition=recognitionConstructor();
  if(!Recognition){
    var unsupportedMessage="Voice input is not supported in this browser. Open this website in the latest Chrome browser over HTTPS.";
    if(isVoiceChat){voiceSession=false;voiceView.classList.add("open");primaryButton.classList.remove("is-active");setVoiceState("idle",unsupportedMessage);updatePrimary();}
    else{dictating=false;composer.classList.remove("recording");micButton.classList.remove("is-active");updatePrimary();setStatus(unsupportedMessage);}
    return;
  }
  stopRecognition();
  if(isVoiceChat){finalTranscript="";interimTranscript="";setVoiceState("listening");}
  else{interimTranscript="";}
  var instance=new Recognition();recognition=instance;instance.lang=isVoiceChat?"en-GB":(navigator.language||"en-US");instance.interimResults=true;instance.continuous=false;instance.maxAlternatives=1;
  instance.onresult=function(event){
    var finalText="",interim="";
    for(var index=event.resultIndex;index<event.results.length;index+=1){
      var result=event.results[index],spoken=result&&result[0]?String(result[0].transcript||"").trim():"";
      if(!spoken)continue;if(result.isFinal)finalText+=(finalText?" ":"")+spoken;else interim+=(interim?" ":"")+spoken;
    }
    if(finalText)finalTranscript=(finalTranscript+" "+finalText).trim();interimTranscript=interim;
    if(!isVoiceChat){input.value=[finalTranscript,interimTranscript].filter(Boolean).join(" ");resizeInput();updatePrimary();}
    else{setVoiceState("listening");}
    if(!isVoiceChat)setStatus("Listening · tap Send when you are finished.");
  };
  instance.onerror=function(event){
    var error=event&&event.error?event.error:"recognition";if(recognition===instance)recognition=null;
    if(error==="no-speech"&&((isVoiceChat&&voiceSession&&voiceModeChoice==="hands-free")||(!isVoiceChat&&dictating)))return;
    var errorMessage=error==="not-allowed"||error==="service-not-allowed"
      ?"Allow microphone access for this website in your browser settings, then tap the voice control to retry."
      :error==="audio-capture"
        ?"No microphone was found. Connect a microphone and try again."
        :error==="network"
          ?"The speech recognition service is unavailable. Check your internet connection and try again."
          :"Voice input stopped. Tap the microphone to try again.";
    if(isVoiceChat){
      voiceSession=false;voiceMuted=false;
      if(voiceSpeechCancel){voiceSpeechCancel();voiceSpeechCancel=null;}
      if(window.speechSynthesis)window.speechSynthesis.cancel();
      voiceView.classList.add("open");primaryButton.classList.remove("is-active");
      setVoiceState("idle",errorMessage);updatePrimary();
    }else{dictating=false;composer.classList.remove("recording");micButton.classList.remove("is-active");updatePrimary();setStatus(errorMessage);}
  };
  instance.onend=function(){
    if(recognition===instance)recognition=null;
    if(isVoiceChat){
      var spoken=[finalTranscript,interimTranscript].filter(Boolean).join(" ").trim();
      if(voiceSession&&spoken&&!busy){sendMessage(spoken,true);}
      else if(voiceSession&&!voiceMuted&&voiceModeChoice==="hands-free"&&!busy){window.setTimeout(function(){if(voiceSession&&!voiceMuted&&voiceModeChoice==="hands-free")listen(true);},220);}
      else if(voiceSession)setVoiceState(voiceMuted?"muted":"ready");
    }else{
      input.value=[finalTranscript,interimTranscript].filter(Boolean).join(" ");resizeInput();
      if(dictating){
        updatePrimary();
        window.setTimeout(function(){if(dictating&&!recognition)listen(false);},180);
      }else{
        composer.classList.remove("recording");micButton.classList.remove("is-active");updatePrimary();
        if(dictationSendAfterStop){
          dictationSendAfterStop=false;
          var transcript=input.value.trim();finalTranscript="";interimTranscript="";
          if(transcript)sendMessage(transcript,false);else setStatus("No speech was detected. Try again.");
        }else{setStatus("");}
      }
    }
  };
  try{instance.start();}
  catch(error){
    if(recognition===instance)recognition=null;
    var startMessage="Microphone could not start. Allow microphone access in your browser settings, then tap to retry.";
    if(isVoiceChat){voiceSession=false;voiceView.classList.add("open");primaryButton.classList.remove("is-active");setVoiceState("idle",startMessage);updatePrimary();}
    else{dictating=false;composer.classList.remove("recording");micButton.classList.remove("is-active");updatePrimary();setStatus(startMessage);}
  }
}
function speakAsWoman(text){
  var synth=window.speechSynthesis;
  if(!synth||typeof window.SpeechSynthesisUtterance==="undefined"){setVoiceState("ready","Speech playback is not supported by this browser.");return Promise.resolve(false);}
  var femalePattern=/female|woman|girl|zira|samantha|susan|karen|victoria|aria|jenny|libby|natasha|sara|tessa|sonia|hazel|kate|serena|amy|martha|fiona|moira|google.*female/i;
  var siriPattern=/siri|susan\s+bennett/i;
  var malePattern=/(^|[^a-z])(male|man|boy)(?=$|[^a-z])|david|mark|guy|ryan|daniel|george|james|fred|thomas|aaron|liam|oliver|benjamin|arthur|lee/i;
  function isBritishEnglish(voice){return /^en[-_]?(GB|UK)(?:$|[-_])/i.test(voice.lang||"")||/\b(?:uk|british|united kingdom)\b/i.test(voice.name+" "+voice.voiceURI);}
  function isEnglish(voice){return /^en(?:[-_]|$)/i.test(voice.lang||"")||/english/i.test(voice.name+" "+voice.voiceURI);}
  function isAmericanEnglish(voice){return /^en[-_]?(US|USA)(?:$|[-_])/i.test(voice.lang||"")||/\b(?:us english|american english|united states)\b/i.test(voice.name+" "+voice.voiceURI);}
  function getFemaleVoice(){
    var voices=synth.getVoices()||[];
    var siri=voices.filter(function(voice){var label=voice.name+" "+voice.voiceURI;return siriPattern.test(label)&&isEnglish(voice)&&!malePattern.test(label);});
    if(siri.length)return siri[0];
    var female=voices.filter(function(voice){var label=voice.name+" "+voice.voiceURI;return femalePattern.test(label)&&!malePattern.test(label);});
    var american=female.filter(isAmericanEnglish);
    if(american.length)return american[0];
    var british=female.filter(isBritishEnglish);
    if(british.length)return british[0];
    var english=female.filter(isEnglish);
    if(english.length)return english[0];
    // Some Android voice engines hide gender metadata; favor US English for the fallback.
    var englishPool=voices.filter(isEnglish);
    var americanFallback=englishPool.filter(isAmericanEnglish);
    var englishFallback=americanFallback.concat(englishPool.filter(function(voice){return !isAmericanEnglish(voice);}));
    var englishNonMale=englishFallback.filter(function(voice){return !malePattern.test(voice.name+" "+voice.voiceURI);});
    var nonMale=voices.filter(function(voice){return !malePattern.test(voice.name+" "+voice.voiceURI);});
    return englishNonMale[0]||englishFallback[0]||nonMale[0]||voices[0];
  }
  function waitForVoice(){
    var current=getFemaleVoice();
    if(current)return Promise.resolve(current);
    return new Promise(function(resolve){
      var finished=false;
      function done(){if(finished)return;finished=true;synth.removeEventListener("voiceschanged",done);resolve(getFemaleVoice()||null);}
      synth.addEventListener("voiceschanged",done,{once:true});
      window.setTimeout(done,650);
    });
  }
  var clean=String(text||"").replace(/https?:\/\/\S+/g," ").replace(/[*_~>|#]+/g," ").replace(/\s+/g," ").trim().slice(0,1600);
  if(!clean)return Promise.resolve(true);
  var parts=clean.match(/[^.!?]+[.!?]*\s*/g)||[clean];
  setVoiceState("speaking");
  return waitForVoice().then(function(girlVoice){
    return new Promise(function(resolve){
      var index=0,finished=false;
      function finish(result){if(finished)return;finished=true;voiceSpeechCancel=null;resolve(result);}
      function speakChunk(textChunk,useDeviceDefault){
        if(finished||!voiceSession){finish(false);return;}
        var utterance=new SpeechSynthesisUtterance(textChunk);
        utterance.lang=(girlVoice&&girlVoice.lang)||"en-US";
        if(!useDeviceDefault&&girlVoice)utterance.voice=girlVoice;
        utterance.pitch=1.16;utterance.rate=0.98;
        var handled=false;
        utterance.onend=function(){if(handled||finished)return;handled=true;next();};
        utterance.onerror=function(){
          if(handled||finished)return;handled=true;
          if(!useDeviceDefault&&voiceSession){
            utterance.onend=null;utterance.onerror=null;
            try{synth.cancel();}catch(error){}
            window.setTimeout(function(){
              if(finished||!voiceSession){finish(false);return;}
              try{if(typeof synth.resume==="function")synth.resume();}catch(error){}
              speakChunk(textChunk,true);
            },100);
            return;
          }
          setVoiceState("ready","Misma could not play the spoken reply. Check your device volume and text-to-speech output, then try again.");
          finish(false);
        };
        try{
          if(typeof synth.resume==="function")synth.resume();
          synth.speak(utterance);
        }catch(error){utterance.onerror();}
      }
      function next(){
        if(finished)return;
        if(index>=parts.length||!voiceSession){finish(true);return;}
        speakChunk(parts[index++].trim(),false);
      }
      voiceSpeechCancel=function(){if(finished)return;try{synth.cancel();}catch(error){}finish(false);};
      try{synth.cancel();if(typeof synth.resume==="function")synth.resume();}catch(error){}
      window.setTimeout(next,80);
    });
  });
}
function sendMessage(rawText,speakReply){
  var text=String(rawText||"").trim();if(!text||busy)return Promise.resolve();
  setVisitorTyping(false);
  if(visitorTypingTimer){window.clearTimeout(visitorTypingTimer);visitorTypingTimer=null;}
  busy=true;
  var controller=speakReply?new AbortController():null,userBubble=null;
  if(controller)voiceRequestController=controller;
  if(!speakReply){input.value="";resizeInput();updatePrimary();stopDictation();}
  else{setVoiceState("thinking");}
  if(!speakReply){userBubble=bubble(text,"user");showTyping();}
  setStatus("");updatePrimary();
  return call({action:"chat",message:text,voice:speakReply===true},controller?controller.signal:undefined).then(function(data){
    if(!speakReply)removeTyping();
    var answer=data.answer||"I could not prepare a reply.";
    if(!speakReply){
      if(userBubble&&data.userMessageId)userBubble.setAttribute("data-message-id",String(data.userMessageId));
      var answerBubble=bubble(answer,"ai",data.aiMessageId);
      renderRecommendations(data.recommendations);
    }
    if(data.handoffPending){conversationStatus="Needs you";if(!speakReply)setStatus("Your message has reached the assistant. A reply will appear here.");}
    if(speakReply&&voiceSession){return speakAsWoman(answer);}
    return null;
  }).catch(function(error){
    if(!speakReply)removeTyping();
    if(error&&error.name==="AbortError")return null;
    if(speakReply&&voiceSession)setVoiceState("ready","Misma could not reply. Please try again.");
    else if(!speakReply)bubble(error.message||"Misma could not complete this request.","err");
  }).then(function(){
    if(voiceRequestController===controller)voiceRequestController=null;
    busy=false;updatePrimary();
    if(voiceSession&&speakReply){
      if(voiceMuted)setVoiceState("muted");
      else if(voiceModeChoice==="hands-free")listen(true);
      else setVoiceState("ready");
    }
  });
}
function stopDictation(){
  dictating=false;dictationSendAfterStop=false;composer.classList.remove("recording");micButton.classList.remove("is-active");stopRecognition();updatePrimary();
}
function finishDictationAndSend(){
  if(!dictating)return;
  dictating=false;dictationSendAfterStop=true;micButton.classList.remove("is-active");setStatus("Finishing recording…");updatePrimary();
  if(recognition){try{recognition.stop();}catch(error){dictationSendAfterStop=false;composer.classList.remove("recording");setStatus("Could not finish microphone input. Try again.");}}
  else{
    dictationSendAfterStop=false;composer.classList.remove("recording");
    var transcript=input.value.trim();finalTranscript="";interimTranscript="";
    if(transcript)sendMessage(transcript,false);else{updatePrimary();setStatus("No speech was detected. Try again.");}
  }
}
function stopVoiceSession(){
  voiceSession=false;voiceMuted=false;
  stopRecognition();
  if(voiceRequestController){voiceRequestController.abort();voiceRequestController=null;}
  if(voiceSpeechCancel){voiceSpeechCancel();voiceSpeechCancel=null;}
  if(window.speechSynthesis)window.speechSynthesis.cancel();
  voiceView.classList.remove("open");primaryButton.classList.remove("is-active");
  setVoiceState("idle");updatePrimary();
  if(!busy)setStatus("");
}
function micBrowserHelp(){
  var ua=navigator.userAgent||"";
  if(/Android/i.test(ua)&&/Chrome/i.test(ua))return "Chrome on Android: tap the site controls icon beside the address bar, open Permissions or Site settings, set Microphone to Allow, then reload this page.";
  if(/iPhone|iPad|iPod/i.test(ua))return "Safari on iPhone or iPad: open Settings > Apps > Safari > Microphone and allow access. You can also open Safari's page menu > Website Settings and allow Microphone. Return to Misma and reload.";
  if(/Firefox/i.test(ua))return "Firefox: select the lock icon beside the address bar, open Permissions, find Use the Microphone, choose Allow, then reload.";
  if(/Chrome|Chromium|Edg/i.test(ua))return "Desktop Chrome: select the tune or lock icon beside the address bar, open Site settings, set Microphone to Allow, then reload.";
  return "Open this website's permissions in your browser settings, set Microphone to Allow, then reload Misma.";
}
function setMicDialogView(view){
  micPermissionDialog.setAttribute("data-view",view);
  micPermissionChoices.style.display=view==="permission"?"grid":"none";
  micPermissionHelp.classList.toggle("open",view!=="permission");
  micPermissionGotIt.classList.toggle("open",view!=="permission");
  micPermissionDialog.setAttribute("aria-hidden","false");
  if(view==="blocked"){
    micPermissionCopy.textContent="Microphone is blocked. Tap the lock icon next to the address bar, open Permissions, set Microphone to Allow, then reload.";
    micPermissionSteps.textContent=micBrowserHelp();
  }else if(view==="no-device"){
    micPermissionCopy.textContent="No microphone was found on this device. Connect or enable a microphone, then try again.";
    micPermissionSteps.textContent="Check that your device has an available microphone and that it is not disabled by your operating system.";
  }else if(view==="insecure"){
    micPermissionCopy.textContent="Microphone access requires a secure HTTPS connection.";
    micPermissionSteps.textContent="Open this website over HTTPS. Browsers block microphone access on ordinary insecure pages.";
  }else if(view==="unsupported"){
    micPermissionCopy.textContent="This browser cannot provide microphone access.";
    micPermissionSteps.textContent="Open the website in a current browser that supports microphone access, using HTTPS.";
  }else{
    micPermissionCopy.textContent="";
    micPermissionSteps.textContent="";
  }
}
function focusMicDialog(){
  var target=micPermissionDialog.querySelector(micPermissionDialog.getAttribute("data-view")==="permission"?".mic-permission-while":".mic-permission-got-it");
  if(target&&typeof target.focus==="function")target.focus();
}
function showMicPermissionPrompt(action){
  pendingMicAction=action||pendingMicAction;
  previousMicFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setMicDialogView("permission");
  micPermissionDialog.classList.add("open");
  window.requestAnimationFrame(focusMicDialog);
}
function hideMicPermissionPrompt(clearAction){
  micPermissionDialog.classList.remove("open");
  micPermissionDialog.setAttribute("aria-hidden","true");
  micPermissionDialog.setAttribute("data-requesting","false");
  micRequesting=false;
  [micPermissionWhile,micPermissionOnce,micPermissionNever].forEach(function(button){button.disabled=false;});
  if(clearAction!==false)pendingMicAction=null;
  if(previousMicFocus&&typeof previousMicFocus.focus==="function")previousMicFocus.focus();
}
function showMicFailure(error){
  var name=error&&error.name||"";
  var view=(!window.isSecureContext)?"insecure":name==="NotFoundError"||name==="DevicesNotFoundError"?"no-device":name==="TypeError"||name==="NotSupportedError"?"unsupported":"blocked";
  if(view==="blocked")micPermissionState="denied";
  setMicDialogView(view);
  micPermissionDialog.classList.add("open");
  micPermissionDialog.setAttribute("aria-hidden","false");
  micRequesting=false;
  micPermissionDialog.setAttribute("data-requesting","false");
  [micPermissionWhile,micPermissionOnce,micPermissionNever].forEach(function(button){button.disabled=false;});
  window.requestAnimationFrame(focusMicDialog);
}
function startPendingMicAction(){
  var action=pendingMicAction;
  pendingMicAction=null;
  if(!action)return;
  if(action==="dictation"){
    finalTranscript="";interimTranscript="";dictationSendAfterStop=false;dictating=true;composer.classList.add("recording");micButton.classList.add("is-active");setStatus("Listening · tap Send when you are finished.");updatePrimary();listen(false);
  }else{
    beginVoiceSessionAfterPermission();
  }
}
function requestMicPermissionAndStart(){
  if(micRequesting)return;
  if(!window.isSecureContext){showMicFailure({name:"SecurityError"});return;}
  if(!navigator.mediaDevices||typeof navigator.mediaDevices.getUserMedia!=="function"){showMicFailure({name:"NotSupportedError"});return;}
  // This call is made synchronously from the selected Allow button's click handler.
  var request;
  try{request=navigator.mediaDevices.getUserMedia({audio:true});}
  catch(error){showMicFailure(error);return;}
  micRequesting=true;
  micPermissionDialog.setAttribute("data-requesting","true");
  [micPermissionWhile,micPermissionOnce,micPermissionNever].forEach(function(button){button.disabled=true;});
  request.then(function(stream){
    stream.getTracks().forEach(function(track){track.stop();});
    micPermissionState="granted";
    micNeverAllowed=false;
    try{localStorage.removeItem(micPreferenceKey);}catch(error){}
    updateMicPreferenceIcon();
    hideMicPermissionPrompt(false);
    startPendingMicAction();
  }).catch(showMicFailure);
}
function requestMicForAction(action){
  if(voiceSession){stopVoiceSession();}
  if(!window.isSecureContext){pendingMicAction=action;showMicFailure({name:"SecurityError"});return;}
  if(!navigator.mediaDevices||typeof navigator.mediaDevices.getUserMedia!=="function"){pendingMicAction=action;showMicFailure({name:"NotSupportedError"});return;}
  // Ask the browser directly; do not show a second Misma permission prompt.
  pendingMicAction=action;
  try{localStorage.removeItem(micPreferenceKey);}catch(error){}
  micNeverAllowed=false;
  updateMicPreferenceIcon();
  requestMicPermissionAndStart();
}
function refreshMicPermission(){
  if(!navigator.permissions||typeof navigator.permissions.query!=="function"){micPermissionState="unsupported";return;}
  navigator.permissions.query({name:"microphone"}).then(function(status){
    micPermissionStatus=status;
    micPermissionState=status.state;
    status.addEventListener("change",function(){micPermissionState=status.state;});
  }).catch(function(){micPermissionState="unsupported";});
}
micPermissionDialog.addEventListener("keydown",function(event){
  if(event.key==="Escape"){event.preventDefault();hideMicPermissionPrompt();return;}
  if(event.key!=="Tab")return;
  var controls=Array.prototype.slice.call(micPermissionDialog.querySelectorAll("button:not([disabled]):not([hidden])")).filter(function(button){return button.offsetParent!==null;});
  if(!controls.length)return;
  var first=controls[0],last=controls[controls.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
});
micPermissionWhile.addEventListener("click",requestMicPermissionAndStart);
micPermissionOnce.addEventListener("click",requestMicPermissionAndStart);
micPermissionNever.addEventListener("click",function(){
  try{localStorage.setItem(micPreferenceKey,"1");}catch(error){}
  micNeverAllowed=true;updateMicPreferenceIcon();hideMicPermissionPrompt();
});
micPermissionGotIt.addEventListener("click",function(){hideMicPermissionPrompt();});
function startVoiceSession(){
  if(voiceSession){stopVoiceSession();return;}if(busy)return;
  // Unlock TTS in the actual user click, before microphone permission may become async.
  try{
    if(window.speechSynthesis&&typeof window.SpeechSynthesisUtterance==="function"){
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
      window.speechSynthesis.cancel();
      if(typeof window.speechSynthesis.resume==="function")window.speechSynthesis.resume();
    }
  }catch(error){}
  if(!recognitionConstructor()){
    voiceView.classList.add("open");primaryButton.classList.remove("is-active");
    setVoiceState("idle","Speech talk is not supported in this browser. Open this website in the latest Chrome browser over HTTPS.");
    return;
  }
  requestMicForAction("speech");
}
function beginVoiceSessionAfterPermission(){voiceView.classList.add("open");voiceSession=true;voiceMuted=false;voiceModeChoice="hands-free";updateVoiceModeChoice();setVoiceState("starting");primaryButton.classList.add("is-active");listen(true);}
function interruptVoice(){
  if(!voiceSession)return;
  if(voiceRequestController){voiceRequestController.abort();voiceRequestController=null;}
  if(voiceSpeechCancel){voiceSpeechCancel();voiceSpeechCancel=null;}
  if(window.speechSynthesis)window.speechSynthesis.cancel();
  stopRecognition();
  if(voiceMuted)setVoiceState("muted");
  else setVoiceState("ready");
}
function changeVoiceMode(nextMode){
  if(nextMode!=="hands-free"&&nextMode!=="push-to-talk")return;
  if(voiceModeChoice===nextMode)return;
  voiceModeChoice=nextMode;updateVoiceModeChoice();
  if(!voiceSession||voiceState==="thinking"||voiceState==="speaking")return;
  stopRecognition();
  if(voiceMuted)setVoiceState("muted");
  else if(voiceModeChoice==="hands-free")listen(true);
  else setVoiceState("ready");
}


$(".launch").addEventListener("click",function(){
  var opened=panel.classList.toggle("open");$(".launch").setAttribute("aria-expanded",String(opened));
  if(opened){
    input.focus();
    var refreshPanel=function(){
      if(!panel.classList.contains("open"))return;
      call({action:"heartbeat"}).catch(function(error){setStatus(error.message);});
      refreshHistory().catch(function(error){setStatus(error.message);});
    };
    if(pendingClose)pendingClose.finally(refreshPanel);else refreshPanel();
  }else closeWidget();
});
$(".close").addEventListener("click",closeWidget);

$(".human").addEventListener("click",function(){handoff.classList.toggle("open");if(handoff.classList.contains("open"))handoff.querySelector("[name='name']").focus();});
input.addEventListener("input",function(){resizeInput();updatePrimary();reportVisitorTyping();});
input.addEventListener("blur",function(){setVisitorTyping(false);});
input.addEventListener("keydown",function(event){if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();if(input.value.trim())sendMessage(input.value,false);}});
$(".composer").addEventListener("submit",function(event){event.preventDefault();if(input.value.trim())sendMessage(input.value,false);});
micButton.addEventListener("click",function(){if(dictating)return;if(busy)return;if(!recognitionConstructor()){setStatus("Microphone dictation is not supported in this browser. Open this website in the latest Chrome browser over HTTPS.");return;}requestMicForAction("dictation");});
primaryButton.addEventListener("click",function(){if(dictating){finishDictationAndSend();return;}if(input.value.trim())sendMessage(input.value,false);else startVoiceSession();});
voiceView.querySelector(".voice-exit").addEventListener("click",stopVoiceSession);
voiceView.querySelector(".voice-end").addEventListener("click",stopVoiceSession);
voiceMuteButton.addEventListener("click",function(){
  if(!voiceSession)return;
  voiceMuted=!voiceMuted;
  if(voiceMuted){stopRecognition();setVoiceState("muted");}
  else if(voiceModeChoice==="hands-free")listen(true);
  else setVoiceState("ready");
});
voiceStopButton.addEventListener("click",interruptVoice);
voiceOrb.addEventListener("click",function(){
  if(!voiceSession){startVoiceSession();return;}
  if(voiceModeChoice==="push-to-talk"){
    if(voiceState==="listening"){if(recognition){try{recognition.stop();}catch(error){setVoiceState("ready");}}}
    else if(voiceState==="ready")listen(true);
  }else if(voiceState==="thinking"||voiceState==="speaking")interruptVoice();
});
voiceModeButtons.forEach(function(button){button.addEventListener("click",function(){changeVoiceMode(button.getAttribute("data-mode"));});});

$(".handoff-submit").addEventListener("click",function(){
  if(busy)return;var data={};handoff.querySelectorAll("input,textarea").forEach(function(element){data[element.name]=element.value.trim();});
  if(!data.name){setStatus("Please enter your name.");return;}busy=true;setStatus("Sending your request…");
  call(Object.assign({action:"human-request"},data)).then(function(result){
    handoff.classList.remove("open");
    handoff.querySelectorAll("input,textarea").forEach(function(element){element.value="";});
    setStatus("Human request sent. A person will reply here.");
    return refreshHistory().then(function(){
      if(!result.confirmationSaved)bubble(result.confirmationText||"Your request to speak with a person has been sent. An assistant will follow up here.","ai");
    });
  }).catch(function(error){setStatus(error.message);}).then(function(){busy=false;updatePrimary();});
});
function scheduleHistoryPoll(){
  if(widgetDestroyed)return;
  if(historyPollTimer)window.clearTimeout(historyPollTimer);
  var delay=conversationStatus==="Needs you"?1400:5000;
  historyPollTimer=window.setTimeout(function(){
    historyPollTimer=null;
    if(widgetDestroyed)return;
    if(panel.classList.contains("open")&&conversation&&!busy){
      refreshHistory().catch(function(){}).finally(scheduleHistoryPoll);
    }else scheduleHistoryPoll();
  },delay);
}
scheduleHistoryPoll();
refreshMicPermission();
  startRenderedWebsiteContentSync();
  call({action:"page-view"}).catch(function(error){console.warn("[Misma] Page refresh check failed:",error.message);});
  return {
    applyConfig:function(config){applyWebsiteSocialLinks(config||{});},
    destroy:function(){
      widgetDestroyed=true;
      if(historyPollTimer)window.clearTimeout(historyPollTimer);
      if(visitorTypingTimer)window.clearTimeout(visitorTypingTimer);
      setVisitorTyping(false);
      stopVoiceSession();
      stopDictation();
      if(host.parentNode)host.parentNode.removeChild(host);
    }
  };
}
var widgetInstance=initWidget({});
var configCacheKey="misma_widget_config_"+key;
var cachedWidgetConfig=null;
try{
  cachedWidgetConfig=JSON.parse(sessionStorage.getItem(configCacheKey)||"null");
  if(cachedWidgetConfig&&cachedWidgetConfig.data)widgetInstance.applyConfig(cachedWidgetConfig.data);
}catch(error){cachedWidgetConfig=null;}
var configRefreshInFlight=false;
function refreshWidgetConfig(){
  if(configRefreshInFlight)return;
  configRefreshInFlight=true;
  var configHeaders={"Content-Type":"application/json"};
  if(cachedWidgetConfig&&cachedWidgetConfig.etag)configHeaders["If-None-Match"]=cachedWidgetConfig.etag;
  return fetch(api,{
    method:"POST",
    headers:configHeaders,
    cache:"no-store",
    body:JSON.stringify({action:"widget-config",siteKey:key,pageUrl:location.href})
  }).then(function(response){
    if(response.status===304&&cachedWidgetConfig&&cachedWidgetConfig.data)return {data:cachedWidgetConfig.data,etag:cachedWidgetConfig.etag};
    return response.json().then(function(data){
      if(!response.ok||data.error||data.connected===false)throw Error(data.error||"This widget key is inactive for this website.");
      return {data:data,etag:response.headers.get("ETag")||null};
    });
  }).then(function(result){
    if(!result||!result.data)return;
    cachedWidgetConfig=result;
    widgetInstance.applyConfig(result.data);
    try{sessionStorage.setItem(configCacheKey,JSON.stringify({data:result.data,etag:result.etag,at:Date.now()}));}catch(error){/* Config still applies for this page view. */}
  }).catch(function(error){
    if(!cachedWidgetConfig) {
      console.warn("[Misma] Widget is disabled for this website.",error&&error.message?error.message:"");
      widgetInstance.destroy();
    } else {
      console.warn("[Misma] Could not refresh widget configuration; keeping the last saved configuration.",error&&error.message?error.message:"");
    }
  }).finally(function(){
    configRefreshInFlight=false;
  });
}
function refreshWidgetConfigWhenActive(){
  if(document.visibilityState==="visible")void refreshWidgetConfig();
}
void refreshWidgetConfig();
window.addEventListener("focus",refreshWidgetConfigWhenActive);
window.addEventListener("pageshow",refreshWidgetConfigWhenActive);
document.addEventListener("visibilitychange",refreshWidgetConfigWhenActive);
})();